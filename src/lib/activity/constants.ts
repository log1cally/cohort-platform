/**
 * activity_events.event_type allowed values per the DB CHECK constraint:
 *   - 'lesson_completed'
 *   - 'assignment_submitted'
 *   - 'live_session_attended'
 *   - 'checkin_completed'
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