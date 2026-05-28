'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireCreator } from '@/lib/auth';

// ----------------- Lessons -----------------

const AddLessonSchema = z.object({
  course_id: z.string().uuid(),
  title: z.string().min(2).max(200),
  drip_day: z.coerce.number().int().min(0).max(365),
});

/**
 * Bound directly to <form action> on /courses/[id], so it resolves to void.
 * Throws on failure; redirects to the new lesson on success.
 */
export async function addLesson(formData: FormData): Promise<void> {
  const parsed = AddLessonSchema.safeParse({
    course_id: formData.get('course_id'),
    title: formData.get('title'),
    drip_day: formData.get('drip_day') ?? 0,
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid input');
  }

  const { supabase, org } = await requireCreator();

  // Course must belong to this tenant.
  const { data: course } = await supabase
    .from('courses')
    .select('id')
    .eq('id', parsed.data.course_id)
    .eq('tenant_id', org.id)
    .single();
  if (!course) throw new Error('Course not found');

  // Append at the end.
  const { data: last } = await supabase
    .from('lessons')
    .select('order_index')
    .eq('course_id', parsed.data.course_id)
    .order('order_index', { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextIndex = (last?.order_index ?? -1) + 1;

  const { data: lesson, error } = await supabase
    .from('lessons')
    .insert({
      tenant_id: org.id,
      course_id: parsed.data.course_id,
      title: parsed.data.title,
      drip_day: parsed.data.drip_day,
      order_index: nextIndex,
    })
    .select('id')
    .single();

  if (error || !lesson) {
    throw new Error(error?.message ?? 'Failed to add lesson');
  }

  revalidatePath(`/courses/${parsed.data.course_id}`);
  redirect(`/courses/${parsed.data.course_id}/lessons/${lesson.id}`);
}

const UpdateLessonSchema = z.object({
  id: z.string().uuid(),
  course_id: z.string().uuid(),
  title: z.string().min(2).max(200),
  content_md: z.string().max(50_000).optional().default(''),
  video_url: z
    .string()
    .url()
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  drip_day: z.coerce.number().int().min(0).max(365),
});

/**
 * Called via useTransition from lesson-edit-form.tsx; returns a result object.
 */
export async function updateLesson(formData: FormData) {
  const parsed = UpdateLessonSchema.safeParse({
    id: formData.get('id'),
    course_id: formData.get('course_id'),
    title: formData.get('title'),
    content_md: formData.get('content_md') ?? '',
    video_url: formData.get('video_url') ?? '',
    drip_day: formData.get('drip_day') ?? 0,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input' };
  }

  const { supabase, org } = await requireCreator();
  const { error } = await supabase
    .from('lessons')
    .update({
      title: parsed.data.title,
      content_md: parsed.data.content_md,
      video_url: parsed.data.video_url ?? null,
      drip_day: parsed.data.drip_day,
    })
    .eq('id', parsed.data.id)
    .eq('tenant_id', org.id);
  if (error) return { error: error.message };

  revalidatePath(`/courses/${parsed.data.course_id}`);
  revalidatePath(
    `/courses/${parsed.data.course_id}/lessons/${parsed.data.id}`,
  );
  return { ok: true };
}

const ReorderSchema = z.object({
  course_id: z.string().uuid(),
  ordered_ids: z.array(z.string().uuid()).min(1),
});

/**
 * Called from lesson-list.tsx via useTransition; returns a result object.
 * Takes lesson ids in the desired display order.
 */
export async function reorderLessons(input: {
  course_id: string;
  ordered_ids: string[];
}) {
  const parsed = ReorderSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input' };
  }

  const { supabase, org } = await requireCreator();

  // Verify every lesson belongs to this tenant + course.
  const { data: lessons } = await supabase
    .from('lessons')
    .select('id')
    .eq('course_id', parsed.data.course_id)
    .eq('tenant_id', org.id);
  const owned = new Set((lessons ?? []).map((l) => l.id));
  for (const id of parsed.data.ordered_ids) {
    if (!owned.has(id)) return { error: 'Unknown lesson in order list' };
  }

  // Rewrite order_index 0..N-1.
  await Promise.all(
    parsed.data.ordered_ids.map((id, idx) =>
      supabase
        .from('lessons')
        .update({ order_index: idx })
        .eq('id', id)
        .eq('tenant_id', org.id),
    ),
  );

  revalidatePath(`/courses/${parsed.data.course_id}`);
  return { ok: true };
}

/**
 * Bound directly to <form action> on the lesson page, so it resolves to void.
 */
export async function deleteLesson(formData: FormData): Promise<void> {
  const id = String(formData.get('id') ?? '');
  const courseId = String(formData.get('course_id') ?? '');
  if (!id || !courseId) throw new Error('Missing id');

  const { supabase, org } = await requireCreator();
  const { error } = await supabase
    .from('lessons')
    .delete()
    .eq('id', id)
    .eq('tenant_id', org.id);
  if (error) throw new Error(error.message);

  revalidatePath(`/courses/${courseId}`);
  redirect(`/courses/${courseId}`);
}

// ----------------- Assignments -----------------
// The schema permits multiple assignments per lesson (no unique constraint),
// but the M2 brief says "attach an assignment" (singular). We enforce
// one-per-lesson in app code: check for an existing row, then update or
// insert accordingly.

const UpsertAssignmentSchema = z.object({
  lesson_id: z.string().uuid(),
  course_id: z.string().uuid(),
  prompt: z.string().min(2).max(20_000),
  rubric: z
    .string()
    .max(20_000)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  allow_files: z
    .union([z.literal('on'), z.literal('true'), z.boolean()])
    .optional()
    .transform((v) => v === true || v === 'on' || v === 'true'),
});

/**
 * Called via useTransition from assignment-editor.tsx; returns a result object.
 */
export async function upsertAssignment(formData: FormData) {
  const parsed = UpsertAssignmentSchema.safeParse({
    lesson_id: formData.get('lesson_id'),
    course_id: formData.get('course_id'),
    prompt: formData.get('prompt') ?? '',
    rubric: formData.get('rubric') ?? '',
    allow_files: formData.get('allow_files') ?? false,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input' };
  }

  const { supabase, org } = await requireCreator();

  // Lesson must belong to this tenant.
  const { data: lesson } = await supabase
    .from('lessons')
    .select('id')
    .eq('id', parsed.data.lesson_id)
    .eq('tenant_id', org.id)
    .single();
  if (!lesson) return { error: 'Lesson not found' };

  // Is there already an assignment for this lesson?
  const { data: existing } = await supabase
    .from('assignments')
    .select('id')
    .eq('lesson_id', parsed.data.lesson_id)
    .eq('tenant_id', org.id)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('assignments')
      .update({
        prompt: parsed.data.prompt,
        rubric: parsed.data.rubric,
        allow_files: parsed.data.allow_files,
      })
      .eq('id', existing.id)
      .eq('tenant_id', org.id);
    if (error) return { error: error.message };
  } else {
    const { error } = await supabase.from('assignments').insert({
      tenant_id: org.id,
      lesson_id: parsed.data.lesson_id,
      prompt: parsed.data.prompt,
      rubric: parsed.data.rubric,
      allow_files: parsed.data.allow_files,
    });
    if (error) return { error: error.message };
  }

  revalidatePath(
    `/courses/${parsed.data.course_id}/lessons/${parsed.data.lesson_id}`,
  );
  return { ok: true };
}

/**
 * Called via useTransition from assignment-editor.tsx; returns a result object.
 */
export async function deleteAssignment(formData: FormData) {
  const lessonId = String(formData.get('lesson_id') ?? '');
  const courseId = String(formData.get('course_id') ?? '');
  if (!lessonId) return { error: 'Missing lesson_id' };

  const { supabase, org } = await requireCreator();
  const { error } = await supabase
    .from('assignments')
    .delete()
    .eq('lesson_id', lessonId)
    .eq('tenant_id', org.id);
  if (error) return { error: error.message };

  revalidatePath(`/courses/${courseId}/lessons/${lessonId}`);
  return { ok: true };
}
