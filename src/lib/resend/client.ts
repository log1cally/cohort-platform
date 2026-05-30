import { Resend } from 'resend';

if (!process.env.RESEND_API_KEY) {
  // Don't throw at import — the cron route handles missing config explicitly
  // so that builds don't fail when the env var isn't yet set.
  console.warn('[resend] RESEND_API_KEY not set — sends will fail');
}

export const resend = new Resend(process.env.RESEND_API_KEY ?? 'missing');

/** Sender — must be on a verified Resend domain in production. */
export const FROM_ADDRESS =
  process.env.RESEND_FROM_ADDRESS ?? 'onboarding@resend.dev';
