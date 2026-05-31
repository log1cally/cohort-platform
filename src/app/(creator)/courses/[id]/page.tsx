import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CourseEditForm } from '@/components/courses/course-edit-form';
import { LessonList } from '@/components/courses/lesson-list';
import { addLesson } from '@/lib/actions/lessons';
import { formatDate, formatMoney } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function CourseEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, org } = await requireCreator();

  const { data: course } = await supabase
    .from('courses')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', org.id)
    .single();
  if (!course) notFound();

  const { data: rawLessons } = await supabase
    .from('lessons')
    .select('id, title, drip_day, order_index, assignments(id)')
    .eq('course_id', course.id)
    .order('order_index', { ascending: true });

  const lessons = (rawLessons ?? []).map((l) => ({
    id: l.id,
    title: l.title,
    drip_day: l.drip_day,
    order_index: l.order_index,
    has_assignment: Array.isArray(l.assignments)
      ? l.assignments.length > 0
      : Boolean(l.assignments),
  }));

  const { data: cohorts } = await supabase
    .from('cohorts')
    .select('id, name, start_date, end_date, price_cents, currency, status')
    .eq('course_id', course.id)
    .eq('tenant_id', org.id)
    .order('start_date', { ascending: true });

  const cohortList = cohorts ?? [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
        
        {/* Simplified Header: Cohorts text & Organization name removed */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {course.title}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Edit course details, manage lessons, and open cohorts.
            </p>
          </div>
          <div>
            <Link href="/dashboard">
              <button className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all duration-150 cursor-pointer">
                Back
              </button>
            </Link>
          </div>
        </div>

        {/* Form & Section Grid */}
        <div className="grid grid-cols-1 gap-8">
          
          {/* Card 1: Course Details */}
          <div className="rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
            <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Course details</h2>
            </div>
            <div className="p-6">
              <CourseEditForm course={course} />
            </div>
          </div>

          {/* Card 2: Lessons Management */}
          <div className="rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
            <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800 flex items-center justify-between gap-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Lessons</h2>
              <span className="text-xs font-medium text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-950 px-2 py-1 rounded">
                Drag rows to reorder
              </span>
            </div>
            
            <div className="p-0">
              {/* Form Input Blocks Styled to slate template design */}
              <form
                action={addLesson}
                className="p-6 border-b border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-[1fr_160px_auto] gap-4 items-end bg-slate-50 dark:bg-slate-900/50"
              >
                <input type="hidden" name="course_id" value={course.id} />
                
                <div className="space-y-1.5">
                  <label htmlFor="title" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Add a lesson
                  </label>
                  <input
                    id="title"
                    name="title"
                    type="text"
                    required
                    maxLength={200}
                    placeholder="Lesson title"
                    className="block w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label htmlFor="drip_day" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Drip day
                    </label>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">Days after start</span>
                  </div>
                  <input
                    id="drip_day"
                    name="drip_day"
                    type="number"
                    min={0}
                    max={365}
                    required
                    defaultValue={0}
                    className="block w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white transition-all"
                  />
                </div>

                <button type="submit" className="inline-flex h-[38px] items-center justify-center rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 active:scale-[0.98] transition-all cursor-pointer">
                  Add
                </button>
              </form>
              
              <LessonList courseId={course.id} initial={lessons} />
            </div>
          </div>

          {/* Card 3: Cohorts Section */}
          <div className="rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
            <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800 flex items-center justify-between gap-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Cohorts</h2>
              {org.stripe_onboarded ? (
                <Link href={`/courses/${course.id}/cohorts/new`}>
                  <button className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 transition-all cursor-pointer">
                    Open a cohort
                  </button>
                </Link>
              ) : (
                <Link href="/onboarding/stripe">
                  <button className="inline-flex items-center justify-center rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-all cursor-pointer">
                    Set up payments first
                  </button>
                </Link>
              )}
            </div>

            <div className="p-0">
              {!org.stripe_onboarded ? (
                <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
                  Connect Stripe to open paid cohorts.
                </p>
              ) : cohortList.length === 0 ? (
                <p className="px-6 py-8 text-sm text-slate-500 dark:text-slate-400">
                  No cohorts yet. Open one to start enrolling students.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {cohortList.map((c) => (
                    <li
                      key={c.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors duration-150"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                        <div className="text-xs text-slate-400 dark:text-slate-500">
                          {formatDate(c.start_date)} → {formatDate(c.end_date)} ·{' '}
                          <span className="font-medium text-slate-600 dark:text-slate-400">
                            {formatMoney(c.price_cents, c.currency)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 flex-shrink-0">
                        <Link
                          href={`/courses/${course.id}/cohorts/${c.id}/students`}
                          className="text-xs font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 underline decoration-blue-500/30 underline-offset-4 transition-colors"
                        >
                          Students →
                        </Link>

                        <Link
                          href={`/courses/${course.id}/cohorts/${c.id}/sessions`}
                          className="text-xs font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 underline decoration-blue-500/30 underline-offset-4 transition-colors"
                        >
                          Live sessions →
                        </Link>

                        {/* Contextual Status Badges */}
                        {c.status === 'open' ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/10 dark:bg-emerald-500/10 dark:text-emerald-400">
                            {c.status}
                          </span>
                        ) : c.status === 'draft' ? (
                          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-500/10 dark:bg-slate-800 dark:text-slate-400">
                            {c.status}
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-600/10 dark:bg-blue-500/10 dark:text-blue-400">
                            {c.status}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Footer Share Block */}
          {course.is_published && (
            <div className="pt-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Public page:{' '}
                <Link
                  href={`/c/${org.slug}/${course.slug}`}
                  className="font-medium text-blue-600 underline decoration-blue-500/30 underline-offset-4 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                >
                  /c/{org.slug}/{course.slug}
                </Link>
              </p>
            </div>
          )}
          
        </div>
      </div>
    </div>
  );
}