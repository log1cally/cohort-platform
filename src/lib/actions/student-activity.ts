'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { recordActivity } from '@/lib/activity/record';
import { weekNumberForCohort } from '@/lib/activity/constants';

// ─── Mark a lesson complete ────────────────────────────────────────────────

const CompleteLessonSchema = z.object({
  lesson_id: z.string().uuid(),
  cohort_id: z.string().uuid(),
});

/**
 * Student marks a lesson as complete. Idempotent — a unique constraint on
 * (cohort_id, lesson_id, student_id) blocks double-credit. Awards
 * ACTIVITY_POINTS.lesson_completed (10) the first time.
 */
export async function markLessonComplete(formData: FormData): Promise<void> {
  const parsed = CompleteLessonSchema.safeParse({
    lesson_id: formData.get('lesson_id'),
    cohort_id: formData.get('cohort_id'),
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid input');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

  // Read tenant_id via the lesson — RLS allows reading unlocked lessons.
  const { data: lesson } = await supabase
    .from('lessons')
    .select('id, tenant_id')
    .eq('id', parsed.data.lesson_id)
    .single();
  if (!lesson) throw new Error('Lesson not available');

  // Insert with conflict ignored — duplicate clicks are a no-op.
  const { data: inserted, error } = await supabase
    .from('lesson_completions')
    .insert({
      tenant_id: lesson.tenant_id,
      cohort_id: parsed.data.cohort_id,
      lesson_id: parsed.data.lesson_id,
      student_id: user.id,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    // 23505 = unique violation = already completed. Treat as success.
    if (error.code !== '23505') throw new Error(error.message);
  }

  // Only award points on FIRST completion. If inserted.id is null it means
  // the row already existed (conflict).
  if (inserted) {
    await recordActivity({
      supabase,
      tenantId: lesson.tenant_id,
      cohortId: parsed.data.cohort_id,
      studentId: user.id,
      eventType: 'lesson_completed',
    });
  }

  revalidatePath(
    `/learn/${parsed.data.cohort_id}/${parsed.data.lesson_id}`,
  );
}

// ─── Mark live session attended ────────────────────────────────────────────

const AttendSchema = z.object({
  live_session_id: z.string().uuid(),
  cohort_id: z.string().uuid(),
});

/**
 * Student claims attendance for a live session. Self-reported (M6 scope —
 * automated tracking via Zoom webhooks is future polish). Idempotent
 * per (live_session_id, student_id).
 *
 * Only allowed for sessions that have started (scheduled_at <= now). A
 * student can't pre-claim attendance for a future session.
 */
export async function markSessionAttended(formData: FormData): Promise<void> {
  const parsed = AttendSchema.safeParse({
    live_session_id: formData.get('live_session_id'),
    cohort_id: formData.get('cohort_id'),
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid input');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

  const { data: session } = await supabase
    .from('live_sessions')
    .select('id, tenant_id, cohort_id, scheduled_at, duration_min')
    .eq('id', parsed.data.live_session_id)
    .single();
  if (!session) throw new Error('Session not found');

  // Window: session must have started, and cannot be more than 24h after end.
  const start = new Date(session.scheduled_at).getTime();
  const end = start + (session.duration_min ?? 60) * 60_000;
  const now = Date.now();
  if (now < start) {
    throw new Error("The session hasn't started yet.");
  }
  if (now > end + 24 * 60 * 60_000) {
    throw new Error('Attendance window for this session has closed.');
  }

  const { data: inserted, error } = await supabase
    .from('session_attendances')
    .insert({
      tenant_id: session.tenant_id,
      cohort_id: parsed.data.cohort_id,
      live_session_id: parsed.data.live_session_id,
      student_id: user.id,
    })
    .select('id')
    .maybeSingle();

  if (error && error.code !== '23505') throw new Error(error.message);

  if (inserted) {
    await recordActivity({
      supabase,
      tenantId: session.tenant_id,
      cohortId: parsed.data.cohort_id,
      studentId: user.id,
      eventType: 'live_session_attended',
    });
  }

  revalidatePath(`/learn/${parsed.data.cohort_id}/sessions`);
}

// ─── Submit weekly check-in ────────────────────────────────────────────────

const CheckinSchema = z.object({
  cohort_id: z.string().uuid(),
  what_went_well: z.string().max(2_000).optional().nullable(),
  what_struggled: z.string().max(2_000).optional().nullable(),
  next_focus: z.string().max(2_000).optional().nullable(),
});

/**
 * Submit a weekly check-in for the current week. Unique on
 * (cohort_id, student_id, week_number) — students update existing entry if
 * they submit again the same week.
 *
 * Points awarded on first submission only.
 */
export async function submitCheckin(formData: FormData): Promise<void> {
  const parsed = CheckinSchema.safeParse({
    cohort_id: formData.get('cohort_id'),
    what_went_well: formData.get('what_went_well') || null,
    what_struggled: formData.get('what_struggled') || null,
    next_focus: formData.get('next_focus') || null,
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid input');
  }

  if (
    !parsed.data.what_went_well &&
    !parsed.data.what_struggled &&
    !parsed.data.next_focus
  ) {
    throw new Error('Please answer at least one question.');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

  // We need cohort.start_date to compute the current week number.
  const { data: cohort } = await supabase
    .from('cohorts')
    .select('id, tenant_id, start_date')
    .eq('id', parsed.data.cohort_id)
    .single();
  if (!cohort) throw new Error('Cohort not found');

  const weekNumber = weekNumberForCohort(cohort.start_date);
  if (weekNumber < 0) {
    throw new Error("This cohort hasn't started yet.");
  }

  const { data: existing } = await supabase
    .from('checkins')
    .select('id')
    .eq('cohort_id', parsed.data.cohort_id)
    .eq('student_id', user.id)
    .eq('week_number', weekNumber)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('checkins')
      .update({
        what_went_well: parsed.data.what_went_well,
        what_struggled: parsed.data.what_struggled,
        next_focus: parsed.data.next_focus,
      })
      .eq('id', existing.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('checkins').insert({
      tenant_id: cohort.tenant_id,
      cohort_id: parsed.data.cohort_id,
      student_id: user.id,
      week_number: weekNumber,
      what_went_well: parsed.data.what_went_well,
      what_struggled: parsed.data.what_struggled,
      next_focus: parsed.data.next_focus,
    });
    if (error) throw new Error(error.message);

    await recordActivity({
      supabase,
      tenantId: cohort.tenant_id,
      cohortId: parsed.data.cohort_id,
      studentId: user.id,
      eventType: 'checkin_completed',
    });
  }

  redirect(`/learn/${parsed.data.cohort_id}/checkin?ok=1`);
}
