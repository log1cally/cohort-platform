import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ACTIVITY_POINTS,
  type ActivityEventType,
} from '@/lib/activity/constants';

type RecordArgs = {
  supabase: SupabaseClient;
  tenantId: string;
  cohortId: string;
  studentId: string;
  eventType: ActivityEventType;
};

/**
 * Insert an activity_events row. Looks up the point value from
 * ACTIVITY_POINTS so callers don't pick arbitrary numbers.
 *
 * Idempotency: this helper does NOT dedup. Callers that need at-most-once
 * (e.g. "completed lesson" being clicked twice) must check first via a
 * select-then-insert pattern. Re-submitting an assignment is allowed to
 * generate multiple assignment_submitted events — each is a real action.
 *
 * Failures are returned, not thrown. Activity logging is opportunistic;
 * the calling flow (submission, approval, etc.) shouldn't fail because
 * the gamification log couldn't be written.
 */
export async function recordActivity({
  supabase,
  tenantId,
  cohortId,
  studentId,
  eventType,
}: RecordArgs): Promise<{ error: string | null }> {
  const { error } = await supabase.from('activity_events').insert({
    tenant_id: tenantId,
    cohort_id: cohortId,
    student_id: studentId,
    event_type: eventType,
    points: ACTIVITY_POINTS[eventType],
  });
  if (error) {
    console.warn(`[activity] failed to record ${eventType}:`, error.message);
    return { error: error.message };
  }
  return { error: null };
}

/**
 * "At-most-once" variant for event types that should only be recorded
 * once per (student, cohort, event_type) combination — e.g. lesson_completed
 * for a specific lesson, where we use the lesson_id baked into a separate
 * dedup check on the caller side.
 *
 * For event types with natural dedup keys (lesson_id, session_id), this
 * helper is NOT used; instead the caller does its own select-then-insert
 * with the right scoping. See markLessonComplete / markSessionAttended.
 */
