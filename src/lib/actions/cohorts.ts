'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireCreator } from '@/lib/auth';
import { createCohortPrice } from '@/lib/stripe/connect';

const CreateCohortSchema = z
  .object({
    course_id: z.string().uuid(),
    name: z.string().min(2).max(120),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    price_cents: z.coerce.number().int().min(0).max(10_000_000),
    currency: z.string().length(3).default('gbp'),
    max_seats: z.coerce.number().int().min(1).max(100_000),
  })
  .refine((d) => d.end_date >= d.start_date, {
    message: 'End date must be on or after start date',
    path: ['end_date'],
  });

/**
 * Create a cohort for a course and a matching one-time Stripe Price on the
 * org's connected account. Requires the creator to have completed Stripe
 * onboarding (stripe_onboarded = true).
 *
 * Bound directly to a <form action>, so it resolves to void and throws on
 * failure (surfaced by the route's error boundary).
 */
export async function createCohort(formData: FormData): Promise<void> {
  const parsed = CreateCohortSchema.safeParse({
    course_id: formData.get('course_id'),
    name: formData.get('name'),
    start_date: formData.get('start_date'),
    end_date: formData.get('end_date'),
    price_cents: formData.get('price_cents'),
    currency: (formData.get('currency') as string | null) ?? 'gbp',
    max_seats: formData.get('max_seats'),
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid input');
  }

  const { supabase, org } = await requireCreator();

  if (!org.stripe_account || !org.stripe_onboarded) {
    throw new Error(
      'Finish Stripe onboarding before opening a cohort.',
    );
  }

  // Course must belong to this tenant.
  const { data: course } = await supabase
    .from('courses')
    .select('id, title')
    .eq('id', parsed.data.course_id)
    .eq('tenant_id', org.id)
    .single();
  if (!course) throw new Error('Course not found');

  // Insert the cohort first (status 'open' so it shows on the public page).
  const { data: cohort, error } = await supabase
    .from('cohorts')
    .insert({
      tenant_id: org.id,
      course_id: parsed.data.course_id,
      name: parsed.data.name,
      start_date: parsed.data.start_date,
      end_date: parsed.data.end_date,
      price_cents: parsed.data.price_cents,
      currency: parsed.data.currency.toLowerCase(),
      max_seats: parsed.data.max_seats,
      status: 'open',
    })
    .select('id')
    .single();
  if (error || !cohort) {
    throw new Error(error?.message ?? 'Failed to create cohort');
  }

  // Create the Stripe Product + Price on the connected account.
  try {
    const { priceId } = await createCohortPrice({
      connectedAccountId: org.stripe_account,
      cohortId: cohort.id,
      productName: `${course.title} — ${parsed.data.name}`,
      amountCents: parsed.data.price_cents,
      currency: parsed.data.currency.toLowerCase(),
    });

    const { error: upErr } = await supabase
      .from('cohorts')
      .update({ stripe_price_id: priceId })
      .eq('id', cohort.id)
      .eq('tenant_id', org.id);
    if (upErr) throw new Error(upErr.message);
  } catch (e) {
    // Roll back the cohort so we don't leave one without a price.
    await supabase.from('cohorts').delete().eq('id', cohort.id);
    throw new Error(
      e instanceof Error ? e.message : 'Stripe price creation failed',
    );
  }

  revalidatePath(`/courses/${parsed.data.course_id}`);
  revalidatePath('/dashboard');
  redirect(`/courses/${parsed.data.course_id}`);
}
