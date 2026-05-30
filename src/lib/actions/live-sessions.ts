'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireCreator } from '@/lib/auth';
import { createMeeting } from '@/lib/zoom/client';

const ScheduleSchema = z.object({
  cohort_id: z.string().uuid(),
  course_id: z.string().uuid(),
  title: z.string().min(2).max(200),
  description: z.string().max(2_000).optional().nullable(),
  // datetime-local fields come through as "YYYY-MM-DDTHH:mm" (no seconds,
  // no timezone). We parse to a Date and store as ISO UTC.
  scheduled_at: z
    .string()
    .min(1)
    .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date/time'),
  duration_min: z.coerce.number().int().min(5).max(480),
});

/**
 * Schedule a live session for a cohort. Creates a Zoom meeting on your
 * S2S host user, then inserts a live_sessions row with the join URL.
 *
 * Failure modes:
 *   - Zoom config missing → throws "ZOOM_X not configured" (env vars).
 *   - Zoom API error → throws with Zoom's response body.
 *   - DB insert fails after Zoom meeting created → orphan meeting on
 *     Zoom side. We currently don't roll back the Zoom meeting. (Polish
 *     item: delete the meeting if the DB write fails.)
 */
export async function scheduleLiveSession(formData: FormData): Promise<void> {
  const parsed = ScheduleSchema.safeParse({
    cohort_id: formData.get('cohort_id'),
    course_id: formData.get('course_id'),
    title: formData.get('title'),
    description: formData.get('description') || null,
    scheduled_at: formData.get('scheduled_at'),
    duration_min: formData.get('duration_min'),
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid input');
  }

  const { supabase, org } = await requireCreator();

  // Verify the cohort belongs to this org. RLS would block writes
  // otherwise, but checking explicitly produces a cleaner error.
  const { data: cohort, error: cErr } = await supabase
    .from('cohorts')
    .select('id, name, course_id')
    .eq('id', parsed.data.cohort_id)
    .eq('tenant_id', org.id)
    .maybeSingle();
  if (cErr) throw new Error(cErr.message);
  if (!cohort) throw new Error('Cohort not found');

  // Parse the local datetime into a UTC ISO string for Zoom.
  const startUtc = new Date(parsed.data.scheduled_at).toISOString();
  if (new Date(startUtc).getTime() < Date.now() - 60_000) {
    throw new Error('Scheduled time must be in the future.');
  }

  // Create the Zoom meeting. This is the slow / external call (~1-2s).
  const meeting = await createMeeting({
    topic: parsed.data.title,
    startTimeIso: startUtc,
    durationMin: parsed.data.duration_min,
    agenda: parsed.data.description ?? '',
  });

  // Persist. zoom_meeting_id is text in our schema (Zoom returns large
  // numbers that can exceed JS Number safety; we store the string form).
  const { error: insErr } = await supabase.from('live_sessions').insert({
    tenant_id: org.id,
    cohort_id: parsed.data.cohort_id,
    title: parsed.data.title,
    description: parsed.data.description ?? null,
    scheduled_at: startUtc,
    duration_min: parsed.data.duration_min,
    zoom_meeting_id: String(meeting.id),
    zoom_join_url: meeting.join_url,
    zoom_start_url: meeting.start_url,
  });
  if (insErr) {
    throw new Error(
      `Meeting created on Zoom but DB write failed: ${insErr.message}. Meeting id ${meeting.id} — delete manually in Zoom if not needed.`,
    );
  }

  revalidatePath(
    `/courses/${parsed.data.course_id}/cohorts/${parsed.data.cohort_id}/sessions`,
  );
  redirect(
    `/courses/${parsed.data.course_id}/cohorts/${parsed.data.cohort_id}/sessions`,
  );
}
