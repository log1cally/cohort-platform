'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import {
  createConnectAccount,
  createDashboardLoginLink,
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
 */
export async function startStripeOnboarding(): Promise<void> {
  const { supabase, user, org } = await requireCreator();

  let accountId = org.stripe_account;
  if (!accountId) {
    accountId = await createConnectAccount({
      orgId: org.id,
      email: user.email ?? undefined,
      orgName: org.name,
    });
    const { error } = await supabase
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

/**
 * Re-check the connected account's status
 */
export async function refreshStripeStatus() {
  const { supabase, org } = await requireCreator();
  if (!org.stripe_account) return { error: 'No Stripe account yet' };

  const status = await getAccountStatus(org.stripe_account);
  const { error } = await supabase
    .from('organisations')
    .update({
      stripe_onboarded: status.detailsSubmitted && status.chargesEnabled,
    })
    .eq('id', org.id);
  if (error) return { error: error.message };

  return {
    ok: true,
    chargesEnabled: status.chargesEnabled,
    payoutsEnabled: status.payoutsEnabled,
    detailsSubmitted: status.detailsSubmitted,
  };
}

export async function refreshStripeStatusAction(): Promise<void> {
  await refreshStripeStatus();
  revalidatePath('/onboarding/stripe');
  revalidatePath('/dashboard');
}

/**
 * Send a Standard-account creator to the live Stripe Dashboard for their
 * connected account. Unlike Express, Standard accounts have full Stripe.com
 * access — they sign in with their own Stripe credentials.
 *
 * We can't deep-link to a specific page on dashboard.stripe.com for a
 * connected account from the platform side (Stripe doesn't expose a magic
 * link for Standard); the creator authenticates themselves at the Stripe
 * end. This action just routes them to the dashboard root.
 */
export async function openStripeDashboard(): Promise<void> {
  const { org } = await requireCreator();
  if (!org.stripe_account) {
    throw new Error('No Stripe account yet — set up payments first.');
  }
  if (!org.stripe_onboarded) {
    throw new Error('Finish Stripe onboarding before opening the dashboard.');
  }

  // Standard accounts: direct them to dashboard.stripe.com. The creator
  // signs in with their own Stripe account credentials and lands on their
  // own dashboard.
  redirect('https://dashboard.stripe.com/');
}
