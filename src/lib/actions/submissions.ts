'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

const SubmitSchema = z.object({
  lesson_id: z.string().uuid(),       // passed from UI — used to resolve the assignment, NOT written to submissions
  cohort_id: z.string().uuid(),
  content_md: z.string().min(1).max(20_000),
  files: z.string().url().nullable().optional(),
});

function triggerAiDraft(submissionId: string) {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ?? '';
  const secret = process.env.AI_FEEDBACK_SECRET;
  if (!base || !secret) {
    // Misconfigured — log and skip silently. The instructor can manually
    // draft via the review page.
    console.warn('[ai-draft] NEXT_PUBLIC_APP_URL or AI_FEEDBACK_SECRET not set; skipping');
    return;
  }

  // Fire-and-forget. We don't await because the AI call takes 5-15s and
  // the student is waiting for their submit to return.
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

/**
 * Create or update the current student's submission for the assignment
 * belonging to a given lesson, in a given cohort.
 *
 * Resolution chain:
 * lesson_id → assignment (one per lesson) → submission keyed by
 * (assignment_id, student_id).
 *
 * IMPORTANT: `submissions` has no `lesson_id` column — only `assignment_id`.
 * The `lesson_id` here is only used to look up which assignment to write to.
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

  // Resolve lesson_id → assignment. The student must be enrolled and the
  // lesson must be unlocked; RLS on `assignments` enforces both.
  const { data: assignment, error: aErr } = await supabase
    .from('assignments')
    .select('id, tenant_id, lesson_id')
    .eq('lesson_id', parsed.data.lesson_id)
    .maybeSingle();
  if (aErr || !assignment) {
    throw new Error('Assignment not available');
  }

  // Look up an existing submission for (assignment, student) — unique pair
  // per the schema's unique (assignment_id, student_id) constraint.
  const { data: existing } = await supabase
    .from('submissions')
    .select('id')
    .eq('assignment_id', assignment.id)
    .eq('student_id', user.id)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('submissions')
      .update({
        content_md: parsed.data.content_md,
        files: parsed.data.files,
        status: 'submitted',          // re-submission resets the review state
        submitted_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .eq('student_id', user.id);
    if (error) throw new Error(error.message);
    triggerAiDraft(existing.id);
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
        // status defaults to 'submitted', submitted_at defaults to now()
      })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    triggerAiDraft(inserted.id);
  }

  revalidatePath(
    `/learn/${parsed.data.cohort_id}/${parsed.data.lesson_id}`,
  );
}