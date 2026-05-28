'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireCreator } from '@/lib/auth';
import { slugify } from '@/lib/utils';

const CreateCourseSchema = z.object({
  title: z.string().min(2).max(120),
  description: z.string().max(2000).optional().default(''),
});

export async function createCourse(formData: FormData) {
  const parsed = CreateCourseSchema.safeParse({
    title: formData.get('title'),
    description: formData.get('description') ?? '',
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input' };
  }

  const { supabase, org } = await requireCreator();

  // Build a unique slug within the tenant.
  let base = slugify(parsed.data.title);
  if (!base) base = 'course';
  let slug = base;
  for (let i = 0; i < 5; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const { data: clash } = await supabase
      .from('courses')
      .select('id')
      .eq('tenant_id', org.id)
      .eq('slug', candidate)
      .maybeSingle();
    if (!clash) {
      slug = candidate;
      break;
    }
  }

  const { data: course, error } = await supabase
    .from('courses')
    .insert({
      tenant_id: org.id,
      title: parsed.data.title,
      slug,
      description: parsed.data.description || null,
    })
    .select('id')
    .single();

  if (error || !course) {
    return { error: error?.message ?? 'Failed to create course' };
  }

  revalidatePath('/dashboard');
  redirect(`/courses/${course.id}`);
}

const UpdateCourseSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(2).max(120),
  description: z.string().max(2000).optional(),
  cover_image_url: z.string().url().optional().nullable(),
  is_published: z
    .union([z.literal('on'), z.literal('true'), z.boolean()])
    .optional()
    .transform((v) => v === true || v === 'on' || v === 'true'),
});

export async function updateCourse(formData: FormData) {
  const parsed = UpdateCourseSchema.safeParse({
    id: formData.get('id'),
    title: formData.get('title'),
    description: formData.get('description') ?? undefined,
    cover_image_url: formData.get('cover_image_url') || null,
    is_published: formData.get('is_published') ?? false,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input' };
  }

  const { supabase, org } = await requireCreator();

  const { error } = await supabase
    .from('courses')
    .update({
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      cover_image_url: parsed.data.cover_image_url ?? null,
      is_published: parsed.data.is_published,
    })
    .eq('id', parsed.data.id)
    .eq('tenant_id', org.id);
  if (error) return { error: error.message };

  revalidatePath(`/courses/${parsed.data.id}`);
  revalidatePath('/dashboard');
  return { ok: true };
}

export async function deleteCourse(formData: FormData) {
  const id = String(formData.get('id') ?? '');
  if (!id) return { error: 'Missing id' };

  const { supabase, org } = await requireCreator();
  const { error } = await supabase
    .from('courses')
    .delete()
    .eq('id', id)
    .eq('tenant_id', org.id);
  if (error) return { error: error.message };

  revalidatePath('/dashboard');
  redirect('/dashboard');
}
