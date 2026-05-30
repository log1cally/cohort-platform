import Anthropic from '@anthropic-ai/sdk';

if (!process.env.ANTHROPIC_API_KEY) {
  // Don't throw at import — the AI route handles missing config explicitly
  // so builds don't fail when the env var isn't yet set.
  console.warn('[anthropic] ANTHROPIC_API_KEY not set — calls will fail');
}

export const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY ?? 'missing',
});

/**
 * Default model. Override per-environment with ANTHROPIC_MODEL if you want
 * to test newer/older snapshots without redeploying code.
 */
export const ANTHROPIC_MODEL =
  process.env.ANTHROPIC_MODEL ?? 'claude-3-5-sonnet-latest';

/**
 * Max output tokens for the feedback draft. Long enough for thoughtful
 * commentary, short enough not to ramble.
 */
export const MAX_OUTPUT_TOKENS = 1500;
