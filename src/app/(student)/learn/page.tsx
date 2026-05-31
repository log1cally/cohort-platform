import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Card, CardBody, Badge } from '@/components/ui/card';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/**
 * Student home — lists cohorts they're enrolled in.
 * Each card links to /learn/<cohort_id> for the cohort's lesson list.
 */
export default async function LearnPage({
  searchParams,
}: {
  searchParams: Promise<{ enrolled?: string }>;
}) {
  const { enrolled } = await searchParams;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirectTo=/learn');

  const { data: rows } = await supabase
    .from('cohort_enrolments')
    .select(
      'id, enrolled_at, cohort:cohorts(id, name, start_date, end_date, status, course:courses(title, slug))',
    )
    .eq('student_id', user.id)
    .order('enrolled_at', { ascending: false });

  const enrolments = rows ?? [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-50 transition-colors duration-200">
      <header className="border-b border-slate-150/80 bg-white dark:border-slate-800/80 dark:bg-slate-900 sticky top-0 z-50 backdrop-blur-sm bg-white/90 dark:bg-slate-900/90">
        <div className="mx-auto max-w-4xl px-6 py-4 text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          My learning
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-10">
        {enrolled && enrolments.length === 0 && (
          <div className="mb-6 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-blue-900 dark:border-blue-950/40 dark:bg-blue-950/20 dark:text-blue-400 flex items-center gap-2">
            <span className="text-base">✨</span>
            <p className="leading-relaxed">
              Payment received — setting up your enrolment. Refresh in a moment if it doesn&apos;t appear.
            </p>
          </div>
        )}

        {enrolments.length === 0 ? (
          <Card className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-6 shadow-xl shadow-slate-200/50 dark:shadow-none">
            <CardBody className="text-sm text-slate-500 dark:text-slate-400">
              You&apos;re not enrolled in any cohorts yet.
            </CardBody>
          </Card>
        ) : (
          <div className="space-y-4">
            {enrolments.map((e) => {
              const cohort = Array.isArray(e.cohort) ? e.cohort[0] : e.cohort;
              const course = cohort
                ? Array.isArray(cohort.course)
                  ? cohort.course[0]
                  : cohort.course
                : null;
              if (!cohort) return null;
              return (
                <Link key={e.id} href={`/learn/${cohort.id}`} className="block group">
                  <Card className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 overflow-hidden shadow-xl shadow-slate-200/40 dark:shadow-none transition-all duration-200 group-hover:scale-[1.005] group-hover:shadow-xl group-hover:shadow-slate-200/70 dark:group-hover:border-slate-700">
                    <CardBody className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {course?.title}
                        </div>
                        <div className="text-sm text-slate-500 dark:text-slate-400 font-medium">
                          {cohort.name} <span className="text-slate-300 dark:text-slate-700 mx-1.5">·</span>{' '}
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            {formatDate(cohort.start_date)} → {formatDate(cohort.end_date)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-start sm:justify-end">
                        <Badge variant="success" className="inline-flex items-center px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/40 dark:border-emerald-900/30">
                          {cohort.status}
                        </Badge>
                      </div>
                    </CardBody>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}

        <p className="mt-10 text-sm">
          <Link 
            href="/discover" 
            className="font-semibold text-blue-600 underline decoration-blue-500/30 underline-offset-4 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
          >
            Browse more courses →
          </Link>
        </p>
      </main>
    </div>
  );
}