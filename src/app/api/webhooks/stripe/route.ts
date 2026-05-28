import { NextResponse, type NextRequest } from 'next/server';
import type Stripe from 'stripe';
import { stripe } from '@/lib/stripe/client';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Stripe webhook.
 *
 * Handles:
 *  - account.updated         → mirror Connect onboarding status to org.
 *  - checkout.session.completed → create the cohort_enrolments row.
 *
 * Connect events arrive with the connected account id in `event.account`.
 * The signature is verified with STRIPE_WEBHOOK_SECRET; never trust the body
 * otherwise.
 */
export async function POST(req: NextRequest) {
  const sig = req.headers.get('stripe-signature');
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!sig || !secret) {
    return NextResponse.json({ error: 'Missing signature' }, { status: 400 });
  }

  const rawBody = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, secret);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Bad signature';
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const admin = createAdminClient();

  switch (event.type) {
    case 'account.updated': {
      const account = event.data.object as Stripe.Account;
      const onboarded =
        Boolean(account.details_submitted) &&
        Boolean(account.charges_enabled);
      await admin
        .from('organisations')
        .update({ stripe_onboarded: onboarded })
        .eq('stripe_account', account.id);
      break;
    }

    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;

      // Only act on paid sessions.
      if (session.payment_status !== 'paid') break;

      const cohortId = session.metadata?.cohort_id;
      const studentId = session.metadata?.student_id;
      if (!cohortId || !studentId) {
        // Nothing we can do without identifiers; ack so Stripe stops retrying.
        break;
      }

      const paymentIntentId =
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : (session.payment_intent?.id ?? null);

      // Idempotent insert: unique(cohort_id, student_id) means a duplicate
      // webhook delivery won't create a second row.
      const { error } = await admin.from('cohort_enrolments').upsert(
        {
          cohort_id: cohortId,
          student_id: studentId,
          stripe_payment_intent: paymentIntentId,
        },
        { onConflict: 'cohort_id,student_id' },
      );
      if (error) {
        // Return 500 so Stripe retries delivery.
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true });
}
