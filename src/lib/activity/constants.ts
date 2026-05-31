/**
 * activity_events.event_type allowed values per the DB CHECK constraint:
 *   - 'lesson_completed'
 *   - 'assignment_submitted'
 *   - 'live_session_attended'
 *   - 'checkin_completed'
 *
 * Point values are tunable here without DB changes. Higher numbers reward
 * higher-effort actions (a written reflection > clicking "done" on a lesson).
 */
export const ACTIVITY_POINTS = {
  lesson_completed: 10,
  assignment_submitted: 25,
  live_session_attended: 20,
  checkin_completed: 15,
} as const;

export type ActivityEventType = keyof typeof ACTIVITY_POINTS;

export const ACTIVITY_LABELS: Record<ActivityEventType, string> = {
  lesson_completed: 'Lesson completed',
  assignment_submitted: 'Assignment submitted',
  live_session_attended: 'Live session attended',
  checkin_completed: 'Weekly check-in',
};

/**
 * Compute the start (Monday 00:00 UTC) of the week that contains `d`.
 * Used by check-ins and the digest cron to bucket per-week.
 */
export function weekStartUtc(d: Date = new Date()): Date {
  const out = new Date(d);
  out.setUTCHours(0, 0, 0, 0);
  // getUTCDay: Sunday = 0, Monday = 1, ..., Saturday = 6.
  // Step back to Monday.
  const day = out.getUTCDay();
  const diff = (day === 0 ? -6 : 1 - day); // Sun → -6, Mon → 0, Tue → -1, ...
  out.setUTCDate(out.getUTCDate() + diff);
  return out;
}

export function formatWeekStart(d: Date): string {
  return d.toISOString().slice(0, 10); // YYYY-MM-DD
}
/**
 * Compute the week number (0-indexed) for a given date relative to the
 * cohort's start_date. Week 0 = the calendar week containing start_date,
 * week 1 = the week after, etc.
 *
 * UTC-day-floored so the boundary is stable across time zones.
 */
export function weekNumberForCohort(
  cohortStartDate: string,
  asOf: Date = new Date(),
): number {
  const start = new Date(cohortStartDate);
  start.setUTCHours(0, 0, 0, 0);
  const now = new Date(asOf);
  now.setUTCHours(0, 0, 0, 0);
  const diffDays = Math.floor(
    (now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );
  return Math.floor(diffDays / 7);
}