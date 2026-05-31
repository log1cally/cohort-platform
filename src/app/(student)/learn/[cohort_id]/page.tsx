import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type LessonRow = {
  id: string;
  title: string;
  drip_day: number;
  order_index: number;
};

export default async function CohortLessonsPage({
  params,
}: {
  params: Promise<{ cohort_id: string }>;
}) {
  const { cohort_id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?redirectTo=/learn/${cohort_id}`);

  const { data: enrolment } = await supabase
    .from('cohort_enrolments')
    .select('id, cohort_id')
    .eq('cohort_id', cohort_id)
    .eq('student_id', user.id)
    .maybeSingle();
  if (!enrolment) notFound();

  const { data: cohort } = await supabase
    .from('cohorts')
    .select('id, name, start_date, end_date, status, course_id')
    .eq('id', cohort_id)
    .maybeSingle();
  if (!cohort) notFound();

  const { data: course } = await supabase
    .from('courses')
    .select('id, title, slug')
    .eq('id', cohort.course_id)
    .maybeSingle();

  const { data: lessons } = await supabase
    .rpc('list_cohort_lessons', { p_cohort_id: cohort_id });
  const lessonRows = (lessons ?? []) as LessonRow[];

  // Which lessons has this student completed? Used to show ticks on the list.
  const { data: completions } = await supabase
    .from('lesson_completions')
    .select('lesson_id')
    .eq('cohort_id', cohort_id)
    .eq('student_id', user.id);
  const completed = new Set(
    (completions ?? []).map((c) => c.lesson_id),
  );

  const today = new Date();
  const start = new Date(cohort.start_date);
  const daysSinceStart = Math.floor(
    (today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );

  const rows = lessonRows.slice().sort((a, b) => {
    if (a.drip_day !== b.drip_day) return a.drip_day - b.drip_day;
    return a.order_index - b.order_index;
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {course?.title}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {cohort.name} ·{' '}
              {daysSinceStart >= 0
                ? `day ${daysSinceStart + 1}`
                : `starts in ${Math.abs(daysSinceStart)} day${Math.abs(daysSinceStart) === 1 ? '' : 's'}`}
            </p>
          </div>
          <Link
            href="/learn"
            className="text-sm font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 underline decoration-blue-500/30 underline-offset-4"
          >
            ← All cohorts
          </Link>
        </div>

        {/* Cohort nav — leaderboard, sessions, check-in */}
        <nav className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <CohortNavCard
            href={`/learn/${cohort_id}/leaderboard`}
            title="Leaderboard"
            description="See where you stand"
            icon="🏆"
          />
          <CohortNavCard
            href={`/learn/${cohort_id}/sessions`}
            title="Live sessions"
            description="Join scheduled meetings"
            icon="📹"
          />
          <CohortNavCard
            href={`/learn/${cohort_id}/checkin`}
            title="Weekly check-in"
            description="Reflect on the week"
            icon="✏️"
          />
        </nav>

        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Lessons
          </h2>

          {rows.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-6 text-sm text-slate-500 dark:text-slate-400">
              No lessons in this cohort yet.
            </div>
          ) : (
            <ul className="space-y-2">
              {rows.map((l) => {
                const unlocked = daysSinceStart >= l.drip_day;
                const unlocksOn = new Date(start);
                unlocksOn.setDate(unlocksOn.getDate() + l.drip_day);
                const isDone = completed.has(l.id);
                return (
                  <li key={l.id}>
                    {unlocked ? (
                      <Link
                        href={`/learn/${cohort_id}/${l.id}`}
                        className="block rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 px-4 py-3 hover:shadow-md transition"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              {isDone && (
                                <span className="text-emerald-600 dark:text-emerald-400 mr-2" aria-hidden>
                                  ✓
                                </span>
                              )}
                              {l.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              Day {l.drip_day + 1}
                            </div>
                          </div>
                          {isDone ? (
                            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                              Done
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-500/10 dark:text-blue-400">
                              Open
                            </span>
                          )}
                        </div>
                      </Link>
                    ) : (
                      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 px-4 py-3 opacity-60">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-medium text-slate-500 dark:text-slate-400 truncate">
                              🔒 {l.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              Unlocks{' '}
                              {unlocksOn.toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                              })}
                            </div>
                          </div>
                          <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                            Locked
                          </span>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function CohortNavCard({
  href,
  title,
  description,
  icon,
}: {
  href: string;
  title: string;
  description: string;
  icon: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-4 hover:shadow-md transition-all group"
    >
      <div className="text-2xl mb-1" aria-hidden>
        {icon}
      </div>
      <div className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
        {title}
      </div>
      <div className="text-xs text-slate-500 dark:text-slate-400">
        {description}
      </div>
    </Link>
  );
}
