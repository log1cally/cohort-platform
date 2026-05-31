import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { formatMoney } from '@/lib/utils';

export const dynamic = 'force-dynamic';

type DiscoverCohort = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  price_cents: number;
  currency: string;
  status: string;
};

type DiscoverCourse = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  cover_image_url: string | null;
  is_published: boolean;
  tenant_id: string;
  cohorts: DiscoverCohort[];
};

type DiscoverOrg = {
  id: string;
  name: string;
  slug: string;
};

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const search = (q ?? '').trim();
  const supabase = await createClient();

  // "Future" = starts tomorrow or later. We compute tomorrow's UTC date
  // server-side so the boundary is stable per request.
  const tomorrow = new Date();
  tomorrow.setUTCHours(0, 0, 0, 0);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const tomorrowDate = tomorrow.toISOString().slice(0, 10);

  // Strategy: query published courses with a join to their future cohorts.
  // Supabase returns courses with a nested cohorts array filtered server-side.
  // We then drop any course whose cohorts array came back empty (course is
  // published but has no qualifying future cohort).
  let coursesQuery = supabase
    .from('courses')
    .select(
      `id, title, slug, description, cover_image_url, is_published, tenant_id,
       cohorts!inner (
         id, name, start_date, end_date, price_cents, currency, status
       )`,
    )
    .eq('is_published', true)
    .gte('cohorts.start_date', tomorrowDate)
    .in('cohorts.status', ['open', 'running']);

  if (search.length > 0) {
    // ILIKE for case-insensitive title search. Escapes %/_ to avoid wildcard
    // injection from the search input.
    const safe = search.replace(/[%_]/g, '\\$&');
    coursesQuery = coursesQuery.ilike('title', `%${safe}%`);
  }

  const { data: rawCourses, error } = await coursesQuery
    .returns<DiscoverCourse[]>();

  if (error) {
    // Most likely cause: RLS or table not accessible to anon. Render an
    // empty state with the error in dev only.
    console.error('[discover] query failed:', error.message);
  }

  // Drop courses with no qualifying cohorts (defensive; with !inner the join
  // should already exclude these, but be safe).
  const courses = (rawCourses ?? []).filter(
    (c) => Array.isArray(c.cohorts) && c.cohorts.length > 0,
  );

  // Fetch org names + slugs for the courses we're rendering. Done as a
  // single batch query rather than per-course to keep things efficient.
  const tenantIds = Array.from(new Set(courses.map((c) => c.tenant_id)));
  const orgMap = new Map<string, DiscoverOrg>();
  if (tenantIds.length > 0) {
    const { data: orgs } = await supabase
      .from('organisations')
      .select('id, name, slug')
      .in('id', tenantIds)
      .returns<DiscoverOrg[]>();
    for (const o of orgs ?? []) orgMap.set(o.id, o);
  }

  // For each course, pick the SOONEST upcoming cohort to display, and sort
  // the course list by that date.
  const enriched = courses
    .map((c) => {
      const upcoming = [...c.cohorts].sort(
        (a, b) =>
          new Date(a.start_date).getTime() - new Date(b.start_date).getTime(),
      );
      return {
        course: c,
        org: orgMap.get(c.tenant_id) ?? null,
        nextCohort: upcoming[0],
        cohortCount: upcoming.length,
      };
    })
    .filter((e) => e.org !== null) // courses whose org didn't load (rare) are dropped
    .sort(
      (a, b) =>
        new Date(a.nextCohort.start_date).getTime() -
        new Date(b.nextCohort.start_date).getTime(),
    );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
        {/* Header */}
        <div className="space-y-3">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
            Discover courses
          </h1>
          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400">
            Cohorts starting soon — pick one and learn alongside others.
          </p>
        </div>

        {/* Search */}
        <form
          method="get"
          className="flex flex-col sm:flex-row gap-2 sm:items-center"
        >
          <input
            type="search"
            name="q"
            defaultValue={search}
            placeholder="Search courses by title..."
            className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-base sm:text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white transition-all"
          />
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 active:scale-[0.98] transition-all"
          >
            Search
          </button>
          {search && (
            <Link
              href="/discover"
              className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 text-center transition-all"
            >
              Clear
            </Link>
          )}
        </form>

        {/* Results */}
        {enriched.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-8 sm:p-12 text-center">
            <p className="text-base font-medium text-slate-900 dark:text-white mb-1">
              {search
                ? `No courses matching "${search}"`
                : 'No upcoming cohorts right now'}
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {search
                ? 'Try a different search term.'
                : 'Check back soon — creators are opening new cohorts all the time.'}
            </p>
          </div>
        ) : (
          <>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {enriched.length} course{enriched.length === 1 ? '' : 's'} with
              upcoming cohorts
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
              {enriched.map(({ course, org, nextCohort, cohortCount }) => (
                <CourseCard
                  key={course.id}
                  course={course}
                  org={org!}
                  nextCohort={nextCohort}
                  cohortCount={cohortCount}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function CourseCard({
  course,
  org,
  nextCohort,
  cohortCount,
}: {
  course: DiscoverCourse;
  org: DiscoverOrg;
  nextCohort: DiscoverCohort;
  cohortCount: number;
}) {
  const startDate = new Date(nextCohort.start_date);
  const dateLabel = startDate.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year:
      startDate.getFullYear() === new Date().getFullYear()
        ? undefined
        : 'numeric',
  });

  return (
    <Link
      href={`/c/${org.slug}/${course.slug}`}
      className="group flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 overflow-hidden hover:shadow-xl hover:shadow-slate-200/50 dark:hover:shadow-none transition-all duration-200"
    >
      {/* Cover */}
      <div className="aspect-[16/9] bg-slate-100 dark:bg-slate-800 overflow-hidden">
        {course.cover_image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={course.cover_image_url}
            alt=""
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-300 dark:text-slate-700 text-4xl">
            📚
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 p-4 sm:p-5 flex flex-col">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
          {org.name}
        </div>
        <h3 className="font-bold text-lg text-slate-900 dark:text-white leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors line-clamp-2">
          {course.title}
        </h3>
        {course.description && (
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 line-clamp-3 flex-1">
            {course.description}
          </p>
        )}

        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Next cohort
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              {dateLabel}
            </div>
            {cohortCount > 1 && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                +{cohortCount - 1} more
              </div>
            )}
          </div>
          <div className="text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {nextCohort.price_cents === 0 ? '' : 'From'}
            </div>
            <div className="text-base font-bold text-slate-900 dark:text-white">
              {nextCohort.price_cents === 0
                ? 'Free'
                : formatMoney(nextCohort.price_cents, nextCohort.currency)}
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
