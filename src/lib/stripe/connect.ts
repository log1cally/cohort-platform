import { stripe, calcApplicationFee } from './client';

/**
 * Create a Stripe Connect **Standard** account for an org.
 * Standard = Stripe-hosted onboarding + dashboard; simplest to set up.
 */
export async function createConnectAccount(params: {
  orgId: string;
  email?: string;
  orgName: string;
  country?: string;
}) {
  const account = await stripe.accounts.create({
    type: 'standard',
    country: params.country ?? 'GB',
    email: params.email || undefined,
    business_profile: { name: params.orgName },
    metadata: { org_id: params.orgId },
  });
  return account.id;
}

/**
 * One-time onboarding URL (Account Link). The creator follows this to
 * complete KYC on Stripe, then returns to return_url.
 */
export async function createOnboardingLink(params: {
  accountId: string;
  returnUrl: string;
  refreshUrl: string;
}) {
  const link = await stripe.accountLinks.create({ //more params required?
    account: params.accountId,
    type: 'account_onboarding',
    return_url: params.returnUrl,
    refresh_url: params.refreshUrl,
  });
  return link.url;
}

/** Read live status from Stripe (used on return + manual refresh + webhook). */
export async function getAccountStatus(accountId: string) {
  const acc = await stripe.accounts.retrieve(accountId);
  return {
    detailsSubmitted: Boolean(acc.details_submitted),
    chargesEnabled: Boolean(acc.charges_enabled),
    payoutsEnabled: Boolean(acc.payouts_enabled),
  };
}

/**
 * Create a Product + one-time Price for a cohort, ON THE CONNECTED ACCOUNT.
 * Passing { stripeAccount } scopes these objects to the creator's account
 * so funds (minus the platform fee) settle to them.
 */
export async function createCohortPrice(params: {
  connectedAccountId: string;
  cohortId: string;
  productName: string;
  amountCents: number;
  currency: string;
}) {
  const product = await stripe.products.create(
    { name: params.productName, metadata: { cohort_id: params.cohortId } },
    { stripeAccount: params.connectedAccountId },
  );

  const price = await stripe.prices.create(
    {
      product: product.id,
      unit_amount: params.amountCents,
      currency: params.currency,
      metadata: { cohort_id: params.cohortId },
    },
    { stripeAccount: params.connectedAccountId },
  );

  return { productId: product.id, priceId: price.id };
}

/**
 * Create a Checkout Session for a student buying a seat in a cohort.
 *
 * - Runs ON the connected account (Stripe-Account header via { stripeAccount }).
 * - application_fee_amount routes the platform fee to your platform account.
 * - metadata carries cohort_id + student_id so the webhook can create the
 *   enrolment row for the right people.
 */
export async function createCohortCheckoutSession(params: {
  connectedAccountId: string;
  priceId: string;
  amountCents: number;
  currency: string;
  cohortId: string;
  studentId: string;
  customerEmail?: string;
  successUrl: string;
  cancelUrl: string;
}) {
  const session = await stripe.checkout.sessions.create(
    {
      mode: 'payment',
      line_items: [{ price: params.priceId, quantity: 1 }],
      payment_intent_data: {
        application_fee_amount: calcApplicationFee(params.amountCents),
        // ← mirror metadata to the PaymentIntent so refund/charge events
        //   can also identify the cohort + student.
        metadata: { cohort_id: params.cohortId, student_id: params.studentId },
      },
      customer_email: params.customerEmail,
      client_reference_id: params.studentId,
      metadata: { cohort_id: params.cohortId, student_id: params.studentId },
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
    },
    { stripeAccount: params.connectedAccountId },
  );

  return session;
}
/**
 * Generate a single-use Express/Standard Dashboard login URL for a
 * connected account. The creator follows this to access Stripe's hosted
 * dashboard for their account (payouts, transactions, settings).
 * URL is valid for a few minutes and one use only.
 */
export async function createDashboardLoginLink(accountId: string) {
  const link = await stripe.accounts.createLoginLink(accountId);
  return link.url;
}