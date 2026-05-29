'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

const SubmitSchema = z.object({
  lesson_id: z.string().uuid(),
  cohort_id: z.string().uuid(),
  content_md: z.string().min(1).max(20_000),
  files: z
    .array(
      z.object({
        name: z.string().max(255),
        path: z.string().max(500),
        size: z.number().int().nonnegative(),
      }),
    )
    .max(10)
    .optional(),
});

/**
 * Create or update a submission for the current student for a given lesson.
 *
 * RLS enforces:
 *   - student_id = auth.uid()
 *   - lesson must be unlocked (is_lesson_unlocked)
 *
 * The action is idempotent on (lesson_id, student_id) — the user can edit
 * their submission as long as the lesson is unlocked.
 */
export async function submitAssignment(formData: FormData): Promise<void> {
  const filesRaw = formData.get('files_json');
  let files: { name: string; path: string; size: number }[] | undefined;
  if (typeof filesRaw === 'string' && filesRaw.trim().length > 0) {
    try {
      files = JSON.parse(filesRaw);
    } catch {
      throw new Error('Invalid files payload');
    }
  }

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

  // We need tenant_id for the submission row. Read from the lesson — RLS
  // allows reading an unlocked lesson, and submissions.tenant_id mirrors
  // lessons.tenant_id (your owner policy on submissions checks tenant_id).
  const { data: lesson, error: lErr } = await supabase
    .from('lessons')
    .select('id, tenant_id')
    .eq('id', parsed.data.lesson_id)
    .single();
  if (lErr || !lesson) throw new Error('Lesson not available');

  // Has the student already submitted for this lesson? If so, update; else insert.
  const { data: existing } = await supabase
    .from('submissions')
    .select('id')
    .eq('lesson_id', parsed.data.lesson_id)
    .eq('student_id', user.id)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('submissions')
      .update({
        content_md: parsed.data.content_md,
        files: parsed.data.files ?? [],
      })
      .eq('id', existing.id)
      .eq('student_id', user.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('submissions').insert({
      tenant_id: lesson.tenant_id,
      lesson_id: parsed.data.lesson_id,
      student_id: user.id,
      content_md: parsed.data.content_md,
      files: parsed.data.files ?? [],
    });
    if (error) throw new Error(error.message);
  }

  revalidatePath(
    `/learn/${parsed.data.cohort_id}/${parsed.data.lesson_id}`,
  );
}
