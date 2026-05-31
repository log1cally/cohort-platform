import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { Leaderboard } from '@/components/leaderboard/leaderboard';
import type { LeaderboardEntry } from '@/types/leaderboard';

export const dynamic = 'force-dynamic';

type ActivityRow = {
  id: string;
  student_id: string;
  event_type: string;
  points: number;
  created_at: string;
};

export default async function LeaderboardPage({
  params,
}: {
  params: Promise<{ cohort_id: string }>;
}) {
  const { cohort_id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?redirectTo=/learn/${cohort_id}/leaderboard`);

  // Enrolment guard (also enforced by RLS, but clear 404 instead of empty).
  const { data: enrolment } = await supabase
    .from('cohort_enrolments')
    .select('id')
    .eq('cohort_id', cohort_id)
    .eq('student_id', user.id)
    .maybeSingle();
  if (!enrolment) notFound();

  const { data: cohort } = await supabase
    .from('cohorts')
    .select('id, name, course_id')
    .eq('id', cohort_id)
    .maybeSingle();

  // Initial activity load.
  const { data: events } = await supabase
    .from('activity_events')
    .select('id, student_id, event_type, points, created_at')
    .eq('cohort_id', cohort_id)
    .order('created_at', { ascending: false })
    .returns<ActivityRow[]>();

  // Aggregate by student.
  const totals = aggregateEntries(events ?? []);

  // Look up display names. profiles is the right table (auth.users-linked).
  // We use admin for the lookup since RLS on profiles may not let students
  // read each other's rows by default.
  const studentIds = totals.map((t) => t.student_id);
  const nameMap = new Map<string, string>();
  if (studentIds.length > 0) {
    const admin = createAdminClient();
    const { data: profiles } = await admin
      .from('profiles')
      .select('id, full_name, email')
      .in('id', studentIds);
    for (const p of profiles ?? []) {
      // Prefer full_name; fall back to email-prefix; never expose full email
      // on the leaderboard.
      const name =
        p.full_name ||
        (p.email ? p.email.split('@')[0] : null) ||
        'Student';
      nameMap.set(p.id, name);
    }
  }

  const entries: LeaderboardEntry[] = totals.map((t) => ({
    ...t,
    display_name: nameMap.get(t.student_id) ?? 'Student',
  }));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Leaderboard
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {cohort?.name ?? 'Cohort'} — updates live
            </p>
          </div>
          <Link
            href={`/learn/${cohort_id}`}
            className="text-sm font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 underline decoration-blue-500/30 underline-offset-4"
          >
            ← Back to cohort
          </Link>
        </div>

        <Leaderboard
          cohortId={cohort_id}
          currentUserId={user.id}
          initialEntries={entries}
        />
      </div>
    </div>
  );
}

/**
 * Aggregate raw activity events into per-student totals, sorted descending
 * by points then by event count.
 */
function aggregateEntries(
  events: ActivityRow[],
): { student_id: string; points: number; events: number }[] {
  const totals = new Map<string, { points: number; events: number }>();
  for (const e of events) {
    const prev = totals.get(e.student_id) ?? { points: 0, events: 0 };
    prev.points += e.points;
    prev.events += 1;
    totals.set(e.student_id, prev);
  }
  return Array.from(totals.entries())
    .map(([student_id, t]) => ({ student_id, ...t }))
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      return b.events - a.events;
    });
}
