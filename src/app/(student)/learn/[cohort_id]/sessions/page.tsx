import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { AttendanceButton } from '@/components/learn/attendance-button';

export const dynamic = 'force-dynamic';

type SessionRow = {
  id: string;
  title: string;
  description: string | null;
  scheduled_at: string;
  duration_min: number;
  zoom_join_url: string | null;
};

export default async function StudentSessionsPage({
  params,
}: {
  params: Promise<{ cohort_id: string }>;
}) {
  const { cohort_id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?redirectTo=/learn/${cohort_id}/sessions`);

  const { data: enrolment } = await supabase
    .from('cohort_enrolments')
    .select('id')
    .eq('cohort_id', cohort_id)
    .eq('student_id', user.id)
    .maybeSingle();
  if (!enrolment) notFound();

  const { data: cohort } = await supabase
    .from('cohorts')
    .select('id, name')
    .eq('id', cohort_id)
    .maybeSingle();

  // IMPORTANT: deliberately NOT selecting zoom_start_url. That URL is the
  // host-control link; students should never have it.
  const { data: sessions } = await supabase
    .from('live_sessions')
    .select('id, title, description, scheduled_at, duration_min, zoom_join_url')
    .eq('cohort_id', cohort_id)
    .order('scheduled_at', { ascending: true })
    .returns<SessionRow[]>();

  // Which sessions has this student already marked attended? Used to hide
  // the "I attended" button after they've claimed credit.
  const { data: attendances } = await supabase
    .from('session_attendances')
    .select('live_session_id')
    .eq('student_id', user.id)
    .eq('cohort_id', cohort_id);
  const attended = new Set(
    (attendances ?? []).map((a) => a.live_session_id),
  );

  const now = Date.now();
  const allSessions = sessions ?? [];
  const upcoming = allSessions.filter(
    (s) => new Date(s.scheduled_at).getTime() >= now,
  );
  const past = allSessions.filter(
    (s) => new Date(s.scheduled_at).getTime() < now,
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Live sessions
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {cohort?.name ?? 'Cohort'}
            </p>
          </div>
          <Link
            href={`/learn/${cohort_id}`}
            className="text-sm font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 underline decoration-blue-500/30 underline-offset-4"
          >
            ← Back to cohort
          </Link>
        </div>

        {allSessions.length === 0 && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-6 text-sm text-slate-500 dark:text-slate-400">
            No sessions scheduled yet.
          </div>
        )}

        {upcoming.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Upcoming
            </h2>
            {upcoming.map((s) => (
              <SessionCard key={s.id} session={s} cohortId={cohort_id} alreadyAttended={attended.has(s.id)} />
            ))}
          </section>
        )}

        {past.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Past
            </h2>
            {past.map((s) => (
              <SessionCard key={s.id} session={s} cohortId={cohort_id} alreadyAttended={attended.has(s.id)} isPast />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

function SessionCard({
  session,
  cohortId,
  alreadyAttended,
  isPast,
}: {
  session: SessionRow;
  cohortId: string;
  alreadyAttended: boolean;
  isPast?: boolean;
}) {
  const start = new Date(session.scheduled_at);
  const end = new Date(start.getTime() + session.duration_min * 60_000);
  const now = Date.now();
  const isLive = now >= start.getTime() && now <= end.getTime();
  const canAttend =
    now >= start.getTime() &&
    now <= end.getTime() + 24 * 60 * 60_000 &&
    !alreadyAttended;

  return (
    <div className={`rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-4 sm:p-5 ${isPast && !alreadyAttended ? 'opacity-70' : ''}`}>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="flex-1 min-w-0 space-y-1">
          <div className="font-semibold text-slate-900 dark:text-white">
            {session.title}
            {isLive && (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden />
                Live now
              </span>
            )}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {start.toLocaleString()} → {end.toLocaleTimeString()}{' '}
            <span className="opacity-70">({session.duration_min} min)</span>
          </div>
          {session.description && (
            <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap pt-1">
              {session.description}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 pt-3 mt-3 border-t border-slate-100 dark:border-slate-800">
        {session.zoom_join_url && (
          <a
            href={session.zoom_join_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 no-underline transition-all"
          >
            Join meeting
          </a>
        )}
        {alreadyAttended ? (
          <span className="inline-flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400">
            ✓ Attended (+20 pts)
          </span>
        ) : canAttend ? (
          <AttendanceButton sessionId={session.id} cohortId={cohortId} />
        ) : null}
      </div>
    </div>
  );
}
