import Stripe from 'stripe';

if (!process.env.STRIPE_SECRET_KEY) {
  throw new Error('STRIPE_SECRET_KEY is not set');
}

// Guardrail: this project is test-mode only. Refuse to boot with a live key
// so you can never accidentally charge real cards.
if (process.env.STRIPE_SECRET_KEY.startsWith('sk_live_')) {
  throw new Error(
    'Live Stripe key detected. This project is test-mode only — use an sk_test_ key.',
  );
}

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  appInfo: { name: 'CohortPlatform', version: '0.1.0' },
});

/** Platform fee taken on each enrolment, in basis points (500 = 5%). */
export const PLATFORM_FEE_BPS = Number(
  process.env.PLATFORM_FEE_BPS ?? '500',
);

export function calcApplicationFee(amountCents: number): number {
  return Math.round((amountCents * PLATFORM_FEE_BPS) / 10_000);
}
