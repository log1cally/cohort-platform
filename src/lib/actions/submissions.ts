'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { recordActivity } from '@/lib/activity/record';

const SubmitSchema = z.object({
  lesson_id: z.string().uuid(),       // used to resolve assignment, not written to submissions
  cohort_id: z.string().uuid(),
  content_md: z.string().min(1).max(20_000),
  files: z.string().url().nullable().optional(),
});

/**
 * Create or update the current student's submission. Resolves lesson_id →
 * assignment, then keys submission by (assignment_id, student_id).
 *
 * M6 addition: records an 'assignment_submitted' activity_events row each
 * time. Re-submissions DO count again — the brief treats each submission as
 * a meaningful action.
 *
 * Still does the M5 fire-and-forget AI draft.
 */
export async function submitAssignment(formData: FormData): Promise<void> {
  const filesRaw = formData.get('files');
  const files =
    typeof filesRaw === 'string' && filesRaw.length > 0 ? filesRaw : null;

  const parsed = SubmitSchema.safeParse({
    lesson_id: formData.get('lesson_id'),
    cohort_id: formData.get('cohort_id'),
    content_md: formData.get('content_md'),
    files,
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid input');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

  // Resolve lesson_id → assignment.
  const { data: assignment, error: aErr } = await supabase
    .from('assignments')
    .select('id, tenant_id, lesson_id')
    .eq('lesson_id', parsed.data.lesson_id)
    .maybeSingle();
  if (aErr || !assignment) {
    throw new Error('Assignment not available');
  }

  const { data: existing } = await supabase
    .from('submissions')
    .select('id')
    .eq('assignment_id', assignment.id)
    .eq('student_id', user.id)
    .maybeSingle();

  let submissionId: string;
  if (existing) {
    const { error } = await supabase
      .from('submissions')
      .update({
        content_md: parsed.data.content_md,
        files: parsed.data.files,
        status: 'submitted',
        submitted_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .eq('student_id', user.id);
    if (error) throw new Error(error.message);
    submissionId = existing.id;
  } else {
    const { data: inserted, error } = await supabase
      .from('submissions')
      .insert({
        tenant_id: assignment.tenant_id,
        cohort_id: parsed.data.cohort_id,
        assignment_id: assignment.id,
        student_id: user.id,
        content_md: parsed.data.content_md,
        files: parsed.data.files,
      })
      .select('id')
      .single();
    if (error || !inserted) throw new Error(error?.message ?? 'Insert failed');
    submissionId = inserted.id;
  }

  // M6: record gamification event. Failures are logged but don't fail the
  // submission — gamification is opportunistic.
  await recordActivity({
    supabase,
    tenantId: assignment.tenant_id,
    cohortId: parsed.data.cohort_id,
    studentId: user.id,
    eventType: 'assignment_submitted',
  });

  // M5: fire AI draft in the background (no await).
  triggerAiDraft(submissionId);

  revalidatePath(
    `/learn/${parsed.data.cohort_id}/${parsed.data.lesson_id}`,
  );
}

function triggerAiDraft(submissionId: string) {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ?? '';
  const secret = process.env.AI_FEEDBACK_SECRET;
  if (!base || !secret) {
    console.warn(
      '[ai-draft] NEXT_PUBLIC_APP_URL or AI_FEEDBACK_SECRET not set; skipping',
    );
    return;
  }
  void fetch(`${base}/api/ai/feedback`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-internal-secret': secret,
    },
    body: JSON.stringify({ submission_id: submissionId }),
  }).catch((err) => {
    console.error('[ai-draft] fire-and-forget failed:', err);
  });
}
