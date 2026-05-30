'use server';

import { revalidatePath } from 'next/cache';
import { requireCreator } from '@/lib/auth';

/**
 * Re-run the AI draft for a submission. Calls /api/ai/feedback from the
 * server with the internal secret. The route updates ai_feedback and sets
 * status='ai_drafted'.
 *
 * Bound to a <form action> on the submission review page.
 */
export async function redraftAiFeedback(formData: FormData): Promise<void> {
  const submissionId = String(formData.get('submission_id') ?? '');
  if (!submissionId) throw new Error('submission_id required');

  // requireCreator gates this to org owners only.
  const { org } = await requireCreator();

  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ?? '';
  const secret = process.env.AI_FEEDBACK_SECRET;
  if (!base || !secret) {
    throw new Error('AI feedback is not configured on the server');
  }

  // Server-to-server call. AWAIT this one because the instructor clicked
  // the button and is waiting for a refresh.
  const res = await fetch(`${base}/api/ai/feedback`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-internal-secret': secret,
    },
    body: JSON.stringify({ submission_id: submissionId }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`AI draft failed: ${text || res.statusText}`);
  }

  // Refresh the review page so the new draft renders.
  revalidatePath('/courses', 'layout');

  // org is only used so requireCreator runs — silence unused-var.
  void org;
}
