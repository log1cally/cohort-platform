'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createCohortCheckoutSession } from '@/lib/stripe/connect';

function appUrl() {
  const u = process.env.NEXT_PUBLIC_APP_URL;
  if (!u) throw new Error('NEXT_PUBLIC_APP_URL is not set');
  return u.replace(/\/$/, '');
}

/**
 * Start checkout for a cohort. The buyer must be signed in (we need a
 * student_id that's a real auth user, because cohort_enrolments.student_id
 * references auth.users). Redirects to Stripe Checkout on the connected
 * account; the webhook creates the enrolment after payment.
 *
 * Bound to a <form action> on the public course page.
 */
export async function startCheckout(formData: FormData): Promise<void> {
  const cohortId = String(formData.get('cohort_id') ?? '');
  if (!cohortId) throw new Error('Missing cohort_id');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Must be logged in to enrol. Send to login, then back to the course.
  if (!user) {
    const orgSlug = String(formData.get('org_slug') ?? '');
    const courseSlug = String(formData.get('course_slug') ?? '');
    redirect(`/login?redirectTo=${encodeURIComponent(`/c/${orgSlug}/${courseSlug}`)}`);
  }

  // Already-enrolled guard. If a row exists for this (cohort, student)
  // pair, redirect to the cohort home instead of creating a new Checkout
  // session and charging them again.
  const { data: existing } = await supabase
    .from('cohort_enrolments')
    .select('id')
    .eq('cohort_id', cohortId)
    .eq('student_id', user.id)
    .maybeSingle();

  if (existing) {
    redirect(`/learn/${cohortId}`);
  }

  // Load the cohort + its org's connected account. RLS allows reading an
  // open cohort of a published course (see migration policy).
  const { data: cohort, error } = await supabase
    .from('cohorts')
    .select(
      'id, name, price_cents, currency, status, stripe_price_id, tenant_id, course:courses(slug), organisation:organisations!cohorts_tenant_id_fkey(slug, stripe_account, stripe_onboarded)',
    )
    .eq('id', cohortId)
    .single();

  if (error || !cohort) throw new Error('Cohort not found');
  if (cohort.status !== 'open') throw new Error('This cohort is not open');
  if (!cohort.stripe_price_id) throw new Error('Cohort has no price');

  const org = Array.isArray(cohort.organisation)
    ? cohort.organisation[0]
    : cohort.organisation;
  if (!org?.stripe_account || !org.stripe_onboarded) {
    throw new Error('This creator cannot accept payments yet');
  }

  const course = Array.isArray(cohort.course)
    ? cohort.course[0]
    : cohort.course;
  const base = appUrl();

  const session = await createCohortCheckoutSession({
    connectedAccountId: org.stripe_account,
    priceId: cohort.stripe_price_id,
    amountCents: cohort.price_cents,
    currency: cohort.currency,
    cohortId: cohort.id,
    studentId: user.id,
    customerEmail: user.email ?? undefined,
    successUrl: `${base}/learn?enrolled=1`,
    cancelUrl: `${base}/c/${org?.slug ?? ''}/${course?.slug ?? ''}?canceled=1`,
  });

  if (!session.url) throw new Error('Stripe did not return a checkout URL');
  redirect(session.url);
}