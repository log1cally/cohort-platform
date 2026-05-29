import Link from 'next/link';
import { requireCreator } from '@/lib/auth';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const { supabase, org } = await requireCreator();

  const { data: courses } = await supabase
    .from('courses')
    .select('id, title, slug, is_published, created_at')
    .eq('tenant_id', org.id)
    .order('created_at', { ascending: false });

  const list = courses ?? [];

  return (
    // Outer Shell Wrapper matching the Cool Slate layout
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
        
        {/* Page Header Segment */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Dashboard
              </h1>
              {/* Organization Name printed clearly alongside the main header view */}
              <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-700/10 dark:bg-blue-500/10 dark:text-blue-400 dark:ring-blue-500/20">
                🏢 {org.name}
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Manage and monitor your courses.
            </p>
          </div>
          
          {/* Action Header Button */}
          <div>
            <Link href="/courses/new">
              <button className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 active:scale-[0.98] transition-all duration-150 cursor-pointer">
                New course
              </button>
            </Link>
          </div>
        </div>

        {/* Fancy Course List Card Container */}
        <div className="overflow-hidden rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
          <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Courses</h2>
          </div>
          
          <div>
            {list.length === 0 ? (
              /* Empty State Content Block */
              <div className="px-6 py-16 text-center">
                <svg className="mx-auto h-12 w-12 text-slate-400 dark:text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
                <p className="mt-4 text-sm font-medium text-slate-500 dark:text-slate-400">No courses setup yet.</p>
                <div className="mt-6">
                  <Link href="/courses/new">
                    <button className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 active:scale-[0.98] transition-all duration-150 cursor-pointer">
                      Create your first course
                    </button>
                  </Link>
                </div>
              </div>
            ) : (
              /* Table List Content Block */
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {list.map((c) => (
                  <li
                    key={c.id}
                    className="px-6 py-4 flex items-center justify-between hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors duration-150"
                  >
                    <div className="space-y-1">
                      <Link
                        href={`/courses/${c.id}`}
                        className="font-semibold text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400 transition-colors duration-150"
                      >
                        {c.title}
                      </Link>
                      <div className="text-xs text-slate-400 dark:text-slate-500">
                        Created {formatDate(c.created_at)}
                      </div>
                    </div>

                    {/* Adaptive Published/Draft Badges */}
                    {c.is_published ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/10 dark:bg-emerald-500/10 dark:text-emerald-400 dark:ring-emerald-500/20">
                        Published
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-500/10 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700">
                        Draft
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}