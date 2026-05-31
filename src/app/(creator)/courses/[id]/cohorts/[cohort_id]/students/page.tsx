import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

type StudentProgress = {
  student_id: string;
  full_name: string | null;
  email: string | null;
  enrolled_at: string;
  total_points: number;
  lessons_completed: number;
  assignments_submitted: number;
  assignments_approved: number;
  sessions_attended: number;
  latest_checkin_week: number | null;
};

export default async function CohortStudentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; cohort_id: string }>;
  searchParams: Promise<{ sort?: string }>;
}) {
  const { id: courseId, cohort_id } = await params;
  const { sort } = await searchParams;
  const { supabase, org } = await requireCreator();

  // Verify cohort + course are in this org.
  const { data: cohort } = await supabase
    .from('cohorts')
    .select('id, name, start_date, end_date, status, max_seats, course_id')
    .eq('id', cohort_id)
    .eq('tenant_id', org.id)
    .maybeSingle();
  if (!cohort || cohort.course_id !== courseId) notFound();

  const { data: course } = await supabase
    .from('courses')
    .select('id, title')
    .eq('id', courseId)
    .eq('tenant_id', org.id)
    .maybeSingle();

  // ──────────────────────────────────────────────────────────────
  // Pull everything we need in parallel. All queries scope by
  // cohort_id (and the user is org-owner, so RLS allows full reads).
  // ──────────────────────────────────────────────────────────────

  const admin = createAdminClient();

  const [
    enrolmentsRes,
    completionsRes,
    submissionsRes,
    attendancesRes,
    checkinsRes,
    eventsRes,
    lessonsRes,
    assignmentsRes,
    sessionsRes,
  ] = await Promise.all([
    supabase
      .from('cohort_enrolments')
      .select('student_id, enrolled_at')
      .eq('cohort_id', cohort_id),
    supabase
      .from('lesson_completions')
      .select('student_id, lesson_id')
      .eq('cohort_id', cohort_id),
    supabase
      .from('submissions')
      .select('student_id, assignment_id, status')
      .eq('cohort_id', cohort_id),
    supabase
      .from('session_attendances')
      .select('student_id, live_session_id')
      .eq('cohort_id', cohort_id),
    supabase
      .from('checkins')
      .select('student_id, week_number')
      .eq('cohort_id', cohort_id),
    supabase
      .from('activity_events')
      .select('student_id, points')
      .eq('cohort_id', cohort_id),
    // Total unlocked-so-far lessons (for the denominator on "lessons completed").
    supabase
      .from('lessons')
      .select('id, drip_day')
      .eq('course_id', courseId),
    supabase
      .from('assignments')
      .select('id, lesson_id')
      .eq('tenant_id', org.id),
    supabase
      .from('live_sessions')
      .select('id, scheduled_at, duration_min')
      .eq('cohort_id', cohort_id),
  ]);

  const enrolments = enrolmentsRes.data ?? [];

  // Resolve student names + emails via admin (auth.users-tied profiles
  // aren't student-readable by default; org owner can see them, but we
  // use admin client for simplicity).
  const studentIds = enrolments.map((e) => e.student_id);
  const studentProfiles = new Map<
    string,
    { full_name: string | null; email: string | null }
  >();
  if (studentIds.length > 0) {
    const { data: profiles } = await admin
      .from('profiles')
      .select('id, full_name, email')
      .in('id', studentIds);
    for (const p of profiles ?? []) {
      studentProfiles.set(p.id, {
        full_name: p.full_name,
        email: p.email,
      });
    }
  }

  // ──────────────────────────────────────────────────────────────
  // Compute denominators (what's possible to have completed so far).
  // ──────────────────────────────────────────────────────────────

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const start = new Date(cohort.start_date);
  start.setUTCHours(0, 0, 0, 0);
  const daysSinceStart = Math.floor(
    (today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );
  const currentWeekNumber = Math.floor(daysSinceStart / 7);

  // Lessons unlocked so far for this cohort.
  const unlockedLessons = (lessonsRes.data ?? []).filter(
    (l) => l.drip_day <= daysSinceStart,
  );
  const unlockedLessonIds = new Set(unlockedLessons.map((l) => l.id));

  // Assignments belonging to unlocked lessons.
  const unlockedAssignments = (assignmentsRes.data ?? []).filter((a) =>
    unlockedLessonIds.has(a.lesson_id),
  );
  const unlockedAssignmentIds = new Set(unlockedAssignments.map((a) => a.id));

  // Past live sessions (scheduled time has elapsed).
  const now = Date.now();
  const pastSessions = (sessionsRes.data ?? []).filter(
    (s) => new Date(s.scheduled_at).getTime() < now,
  );
  const pastSessionCount = pastSessions.length;

  // ──────────────────────────────────────────────────────────────
  // Aggregate per-student stats.
  // ──────────────────────────────────────────────────────────────

  const byStudent = new Map<string, StudentProgress>();

  for (const e of enrolments) {
    const profile = studentProfiles.get(e.student_id);
    byStudent.set(e.student_id, {
      student_id: e.student_id,
      full_name: profile?.full_name ?? null,
      email: profile?.email ?? null,
      enrolled_at: e.enrolled_at,
      total_points: 0,
      lessons_completed: 0,
      assignments_submitted: 0,
      assignments_approved: 0,
      sessions_attended: 0,
      latest_checkin_week: null,
    });
  }

  for (const c of completionsRes.data ?? []) {
    const s = byStudent.get(c.student_id);
    if (s && unlockedLessonIds.has(c.lesson_id)) s.lessons_completed++;
  }

  for (const sub of submissionsRes.data ?? []) {
    const s = byStudent.get(sub.student_id);
    if (!s || !unlockedAssignmentIds.has(sub.assignment_id)) continue;
    s.assignments_submitted++;
    if (sub.status === 'approved') s.assignments_approved++;
  }

  for (const a of attendancesRes.data ?? []) {
    const s = byStudent.get(a.student_id);
    if (s) s.sessions_attended++;
  }

  for (const ck of checkinsRes.data ?? []) {
    const s = byStudent.get(ck.student_id);
    if (!s) continue;
    if (s.latest_checkin_week == null || ck.week_number > s.latest_checkin_week) {
      s.latest_checkin_week = ck.week_number;
    }
  }

  for (const ev of eventsRes.data ?? []) {
    const s = byStudent.get(ev.student_id);
    if (s) s.total_points += ev.points;
  }

  // Sort by URL param.
  const rows = Array.from(byStudent.values()).sort((a, b) => {
    if (sort === 'points') return b.total_points - a.total_points;
    if (sort === 'name') {
      return (a.full_name || a.email || '').localeCompare(
        b.full_name || b.email || '',
      );
    }
    // Default: most recently enrolled first.
    return new Date(b.enrolled_at).getTime() - new Date(a.enrolled_at).getTime();
  });

  // Roll-up summary at the top of the page.
  const totalStudents = rows.length;
  const totalSeats = cohort.max_seats ?? 0;
  const avgPoints =
    totalStudents > 0
      ? Math.round(
          rows.reduce((n, r) => n + r.total_points, 0) / totalStudents,
        )
      : 0;
  const checkedInThisWeek = rows.filter(
    (r) => r.latest_checkin_week === currentWeekNumber,
  ).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Students
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {course?.title} · {cohort.name}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href={`/courses/${courseId}`}
              className="text-sm font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 underline decoration-blue-500/30 underline-offset-4"
            >
              ← Back to course
            </Link>
          </div>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard
            label="Enrolled"
            value={`${totalStudents}${totalSeats ? ` / ${totalSeats}` : ''}`}
          />
          <StatCard
            label="Avg points"
            value={avgPoints.toString()}
          />
          <StatCard
            label={`Checked in (wk ${currentWeekNumber + 1})`}
            value={`${checkedInThisWeek} / ${totalStudents}`}
          />
          <StatCard
            label="Sessions held"
            value={pastSessionCount.toString()}
          />
        </div>

        {/* Sort controls */}
        <div className="flex items-center gap-2 text-sm">
          <span className="text-slate-500 dark:text-slate-400">Sort:</span>
          <SortLink
            currentSort={sort}
            sortValue=""
            label="Recently enrolled"
            href={`/courses/${courseId}/cohorts/${cohort_id}/students`}
          />
          <SortLink
            currentSort={sort}
            sortValue="points"
            label="Points"
            href={`/courses/${courseId}/cohorts/${cohort_id}/students?sort=points`}
          />
          <SortLink
            currentSort={sort}
            sortValue="name"
            label="Name"
            href={`/courses/${courseId}/cohorts/${cohort_id}/students?sort=name`}
          />
        </div>

        {/* Student list */}
        {rows.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-8 text-center">
            <p className="text-base font-medium text-slate-900 dark:text-white">
              No students enrolled yet.
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Share the public course page to start enrolments.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {rows.map((row) => (
              <StudentRow
                key={row.student_id}
                row={row}
                unlockedLessonCount={unlockedLessons.length}
                unlockedAssignmentCount={unlockedAssignments.length}
                pastSessionCount={pastSessionCount}
                currentWeekNumber={currentWeekNumber}
              />
            ))}
          </div>
        )}

        {/* Legend */}
        <details className="text-sm text-slate-500 dark:text-slate-400">
          <summary className="cursor-pointer">How progress is computed</summary>
          <ul className="mt-2 space-y-1 list-disc pl-5">
            <li>
              <strong>Lessons</strong>: out of {unlockedLessons.length} unlocked
              so far for this cohort.
            </li>
            <li>
              <strong>Assignments</strong>: submitted / approved, out of{' '}
              {unlockedAssignments.length} unlocked assignments.
            </li>
            <li>
              <strong>Sessions</strong>: self-reported attendance, out of{' '}
              {pastSessionCount} past session
              {pastSessionCount === 1 ? '' : 's'}.
            </li>
            <li>
              <strong>Check-in</strong>: shows the most recent week the student
              checked in. Current cohort week is {currentWeekNumber + 1}.
            </li>
            <li>
              <strong>Points</strong>: sum of all activity_events for this
              cohort. (10 per lesson, 25 per assignment submitted, 20 per
              session attended, 15 per check-in.)
            </li>
          </ul>
        </details>
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────
// Small presentational components below — all server-side, no client
// JS needed for the basic display.
// ────────────────────────────────────────────────────────────────────

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 px-4 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
        {label}
      </div>
      <div className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
        {value}
      </div>
    </div>
  );
}

function SortLink({
  currentSort,
  sortValue,
  label,
  href,
}: {
  currentSort: string | undefined;
  sortValue: string;
  label: string;
  href: string;
}) {
  const isActive = (currentSort ?? '') === sortValue;
  return (
    <Link
      href={href}
      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
        isActive
          ? 'bg-blue-600 text-white'
          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800 dark:hover:bg-slate-800'
      }`}
    >
      {label}
    </Link>
  );
}

function StudentRow({
  row,
  unlockedLessonCount,
  unlockedAssignmentCount,
  pastSessionCount,
  currentWeekNumber,
}: {
  row: StudentProgress;
  unlockedLessonCount: number;
  unlockedAssignmentCount: number;
  pastSessionCount: number;
  currentWeekNumber: number;
}) {
  const displayName = row.full_name || row.email || row.student_id;
  const checkedInThisWeek = row.latest_checkin_week === currentWeekNumber;

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-4 sm:p-5">
      {/* Top row: name + points */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-900 dark:text-white truncate">
            {displayName}
          </div>
          {row.full_name && row.email && (
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {row.email}
            </div>
          )}
          <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
            Enrolled{' '}
            {new Date(row.enrolled_at).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              year:
                new Date(row.enrolled_at).getFullYear() ===
                new Date().getFullYear()
                  ? undefined
                  : 'numeric',
            })}
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {row.total_points}
          </div>
          <div className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
            points
          </div>
        </div>
      </div>

      {/* Progress bars */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <ProgressMetric
          label="Lessons"
          numerator={row.lessons_completed}
          denominator={unlockedLessonCount}
        />
        <ProgressMetric
          label={`Assignments`}
          numerator={row.assignments_submitted}
          denominator={unlockedAssignmentCount}
          subtext={
            row.assignments_approved > 0
              ? `${row.assignments_approved} approved`
              : undefined
          }
        />
        <ProgressMetric
          label="Sessions"
          numerator={row.sessions_attended}
          denominator={pastSessionCount}
        />
        <CheckinMetric
          latestWeek={row.latest_checkin_week}
          currentWeek={currentWeekNumber}
          checkedInThisWeek={checkedInThisWeek}
        />
      </div>
    </div>
  );
}

function ProgressMetric({
  label,
  numerator,
  denominator,
  subtext,
}: {
  label: string;
  numerator: number;
  denominator: number;
  subtext?: string;
}) {
  const pct =
    denominator > 0 ? Math.min(100, Math.round((numerator / denominator) * 100)) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </span>
        <span className="text-xs tabular-nums text-slate-700 dark:text-slate-300">
          {numerator} / {denominator}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${
            pct >= 80
              ? 'bg-emerald-500'
              : pct >= 40
                ? 'bg-blue-500'
                : pct > 0
                  ? 'bg-amber-500'
                  : 'bg-slate-300 dark:bg-slate-700'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {subtext && (
        <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
          {subtext}
        </div>
      )}
    </div>
  );
}

function CheckinMetric({
  latestWeek,
  currentWeek,
  checkedInThisWeek,
}: {
  latestWeek: number | null;
  currentWeek: number;
  checkedInThisWeek: boolean;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Check-in
        </span>
        <span className="text-xs tabular-nums text-slate-700 dark:text-slate-300">
          {latestWeek == null ? '—' : `wk ${latestWeek + 1}`}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full ${
            checkedInThisWeek
              ? 'bg-emerald-500 w-full'
              : latestWeek != null && latestWeek === currentWeek - 1
                ? 'bg-amber-500 w-2/3'
                : latestWeek == null
                  ? 'w-0'
                  : 'bg-red-500 w-1/3'
          }`}
        />
      </div>
      <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
        {checkedInThisWeek
          ? 'This week ✓'
          : latestWeek == null
            ? 'Never checked in'
            : `Last: week ${latestWeek + 1}`}
      </div>
    </div>
  );
}
