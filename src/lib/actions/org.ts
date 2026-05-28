'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  createConnectAccount,
  createOnboardingLink,
  getAccountStatus,
} from '@/lib/stripe/connect';

function appUrl() {
  const u = process.env.NEXT_PUBLIC_APP_URL;
  if (!u) throw new Error('NEXT_PUBLIC_APP_URL is not set');
  return u.replace(/\/$/, '');
}

/**
 * Begin (or resume) Stripe Connect onboarding for the creator's org.
 * Creates the connected account if needed, stores its id, then redirects
 * the creator to Stripe's hosted onboarding.
 */
export async function startStripeOnboarding(): Promise<void> {
  const { user, org } = await requireCreator();
  const admin = createAdminClient();

  let accountId = org.stripe_account;
  if (!accountId) {
    accountId = await createConnectAccount({
      orgId: org.id,
      email: user.email ?? undefined,
      orgName: org.name,
    });
    const { error } = await admin
      .from('organisations')
      .update({ stripe_account: accountId })
      .eq('id', org.id);
    if (error) throw new Error(error.message);
  }

  const base = appUrl();
  const url = await createOnboardingLink({
    accountId,
    returnUrl: `${base}/onboarding/stripe?status=return`,
    refreshUrl: `${base}/onboarding/stripe?status=refresh`,
  });

  redirect(url);
}
export async function refreshStripeStatusAction(): Promise<void> {
  await refreshStripeStatus();
}
/**
 * Re-check the connected account's status and mirror it into
 * organisations.stripe_onboarded. Called on return from Stripe and from a
 * manual "Refresh" button.
 */
export async function refreshStripeStatus() {
  const { org } = await requireCreator();
  if (!org.stripe_account) return { error: 'No Stripe account yet' };

  const status = await getAccountStatus(org.stripe_account);
  const admin = createAdminClient();
  const { error } = await admin
    .from('organisations')
    .update({
      // We treat "onboarded" as "can accept charges".
      stripe_onboarded: status.detailsSubmitted && status.chargesEnabled,
    })
    .eq('id', org.id);
  if (error) return { error: error.message };

  revalidatePath('/onboarding/stripe');
  revalidatePath('/dashboard');
  return {
    ok: true,
    chargesEnabled: status.chargesEnabled,
    payoutsEnabled: status.payoutsEnabled,
    detailsSubmitted: status.detailsSubmitted,
  };
}
