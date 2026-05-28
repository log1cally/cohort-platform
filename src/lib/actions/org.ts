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
 */
export async function startStripeOnboarding(): Promise<void> {
  const { user, org } = await requireCreator();
  const admin = createAdminClient();
  let accountId = org.stripe_account;
  let redirectUrl: string;

  try {
    // 1. Create Stripe Account if it doesn't exist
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
        
      if (error) throw new Error(`Database Update Failed: ${error.message}`);
    }

    // 2. Generate the Link
    const base = appUrl();
    redirectUrl = await createOnboardingLink({
      accountId,
      returnUrl: `${base}/onboarding/stripe?status=return`,
      refreshUrl: `${base}/onboarding/stripe?status=refresh`,
    });

  } catch (error) {
    // This logs directly to Vercel/Server console so you can see the exact failure
    console.error('CRITICAL: Stripe Onboarding Action Failed:', error);
    throw new Error('Failed to initialize onboarding with Stripe. Please try again.');
  }

  // CRITICAL: Next.js redirect() must be called OUTSIDE of the try/catch block
  redirect(redirectUrl);
}

/**
 * Re-check the connected account's status
 */
export async function refreshStripeStatus() {
  try {
    const { org } = await requireCreator();
    if (!org.stripe_account) return { error: 'No Stripe account yet' };

    // Set a race/timeout wrapper if getAccountStatus doesn't have internal timeouts
    const status = await getAccountStatus(org.stripe_account);
    const admin = createAdminClient();
    
    const { error } = await admin
      .from('organisations')
      .update({
        stripe_onboarded: status.detailsSubmitted && status.chargesEnabled,
      })
      .eq('id', org.id);

    if (error) throw new Error(`Database sync failed: ${error.message}`);

    revalidatePath('/onboarding/stripe');
    revalidatePath('/dashboard');

    return {
      ok: true,
      chargesEnabled: status.chargesEnabled,
      payoutsEnabled: status.payoutsEnabled,
      detailsSubmitted: status.detailsSubmitted,
    };
  } catch (error: any) {
    console.error('CRITICAL: Refresh Stripe Status Failed:', error);
    return { error: error.message || 'An unexpected error occurred while refreshing status.' };
  }
}

export async function refreshStripeStatusAction(): Promise<void> {
  await refreshStripeStatus();
}