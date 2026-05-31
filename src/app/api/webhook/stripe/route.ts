import { NextResponse, type NextRequest } from 'next/server';
import type Stripe from 'stripe';
import { stripe } from '@/lib/stripe/client';
import { createAdminClient } from '@/lib/supabase/admin';
import { resend, FROM_ADDRESS } from '@/lib/resend/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Stripe webhook.
 *
 * Handles:
 *  - account.updated            → mirror Connect onboarding status to org.
 *  - checkout.session.completed → create the cohort_enrolments row and
 *                                  email the student a confirmation.
 *
 * Connect events arrive with the connected account id in `event.account`.
 * The signature is verified with STRIPE_WEBHOOK_SECRET; never trust the
 * body otherwise.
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

      // Was this student already enrolled before this webhook fired? If so,
      // Stripe is retrying a delivery we already processed — don't re-send
      // the welcome email.
      const { data: existing } = await admin
        .from('cohort_enrolments')
        .select('id')
        .eq('cohort_id', cohortId)
        .eq('student_id', studentId)
        .maybeSingle();
      const isFirstEnrolment = !existing;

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

      // Send the confirmation email only on first enrolment. Failures are
      // caught and logged — we must still return 200 to Stripe so it
      // doesn't retry the whole webhook because of an email hiccup.
      if (isFirstEnrolment) {
        await sendEnrolmentConfirmation({
          cohortId,
          studentId,
        }).catch((err) => {
          console.error('[enrolment email] failed:', err);
        });
      }
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true });
}

// ───────────────────────────────────────────────────────────────────────────
// Enrolment confirmation email.
//
// Uses the admin client (auth-less) to read cohort + course + org + profile
// data, then sends via Resend. All failures are caught by the caller so a
// Resend outage doesn't break the webhook ack.
// ───────────────────────────────────────────────────────────────────────────

async function sendEnrolmentConfirmation(p: {
  cohortId: string;
  studentId: string;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[enrolment email] RESEND_API_KEY not set; skipping');
    return;
  }

  const admin = createAdminClient();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');

  // Pull cohort + course + org + student in parallel.
  const [cohortRes, studentRes] = await Promise.all([
    admin
      .from('cohorts')
      .select('id, name, start_date, end_date, course_id, tenant_id')
      .eq('id', p.cohortId)
      .single(),
    admin
      .from('profiles')
      .select('id, email, full_name')
      .eq('id', p.studentId)
      .single(),
  ]);

  if (cohortRes.error || !cohortRes.data) {
    console.warn('[enrolment email] cohort lookup failed');
    return;
  }
  if (studentRes.error || !studentRes.data?.email) {
    console.warn('[enrolment email] no student email; skipping');
    return;
  }

  const cohort = cohortRes.data;
  const student = studentRes.data;

  const [courseRes, orgRes] = await Promise.all([
    admin
      .from('courses')
      .select('title')
      .eq('id', cohort.course_id)
      .single(),
    admin
      .from('organisations')
      .select('name')
      .eq('id', cohort.tenant_id)
      .single(),
  ]);

  const courseTitle = courseRes.data?.title ?? 'your course';
  const orgName = orgRes.data?.name ?? 'the team';
  const cohortUrl = `${appUrl}/learn/${cohort.id}`;

  await resend.emails.send({
    from: FROM_ADDRESS,
    to: student.email,
    subject: `You're enrolled — ${courseTitle}`,
    html: enrolmentHtml({
      studentName: student.full_name,
      orgName,
      courseTitle,
      cohortName: cohort.name,
      startDate: cohort.start_date,
      endDate: cohort.end_date,
      cohortUrl,
    }),
  });
}

function enrolmentHtml(p: {
  studentName: string | null;
  orgName: string;
  courseTitle: string;
  cohortName: string;
  startDate: string;
  endDate: string;
  cohortUrl: string;
}): string {
  const greeting = p.studentName
    ? `Hi ${escapeHtml(p.studentName)},`
    : 'Hi,';
  const start = new Date(p.startDate).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const end = new Date(p.endDate).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
  });
  return `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; line-height: 1.5; color: #1e293b;">
      <p>${greeting}</p>
      <p>You're enrolled in <strong>${escapeHtml(p.courseTitle)}</strong> with ${escapeHtml(p.orgName)}.</p>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px 20px;margin:20px 0;">
        <div style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:#64748b;margin-bottom:8px;">
          Your cohort
        </div>
        <div style="font-size:16px;font-weight:600;color:#0f172a;margin-bottom:4px;">
          ${escapeHtml(p.cohortName)}
        </div>
        <div style="font-size:14px;color:#475569;">
          ${start} → ${end}
        </div>
      </div>

      <p>Lessons will unlock day-by-day from the start date. You can also submit assignments, attend live sessions, and check in weekly — all from your cohort home page.</p>

      <p style="margin: 28px 0;">
        <a href="${p.cohortUrl}" style="background:#2563eb;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">
          Go to cohort
        </a>
      </p>

      <p style="color:#64748b;font-size:13px;">
        Or paste this link in your browser:<br/>
        <span style="color:#475569;">${p.cohortUrl}</span>
      </p>

      <p style="color:#64748b;font-size:13px;margin-top:32px;">— ${escapeHtml(p.orgName)}</p>
    </div>
  `;
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}