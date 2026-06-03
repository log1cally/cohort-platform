import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Button } from '@/components/ui/button';
import { Card, CardBody, Badge } from '@/components/ui/card';
import { startCheckout } from '@/lib/actions/checkout';
import { formatDate, formatMoney } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function PublicCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ org_slug: string; course_slug: string }>;
  searchParams: Promise<{ canceled?: string }>;
}) {
  const { org_slug, course_slug } = await params;
  const { canceled } = await searchParams;
  const supabase = await createClient();

  const { data: org } = await supabase
    .from('organisations')
    .select('id, name, slug')
    .eq('slug', org_slug)
    .maybeSingle();
  if (!org) notFound();

  const { data: course } = await supabase
    .from('courses')
    .select('id, title, description, cover_image_url')
    .eq('tenant_id', org.id)
    .eq('slug', course_slug)
    .eq('is_published', true)
    .maybeSingle();
  if (!course) notFound();

  const { data: cohorts } = await supabase
    .from('cohorts')
    .select('id, name, start_date, end_date, price_cents, currency, status')
    .eq('course_id', course.id)
    .eq('status', 'open')
    .order('start_date', { ascending: true });

  const list = cohorts ?? [];

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Creators have an organisations row where they own the tenant. Anyone
  // without one is treated as a student (or as anonymous, which routes to
  // login via the action).
  let isCreator = false;
  if (user) {
    const { data: ownedOrg } = await supabase
      .from('organisations')
      .select('id')
      .eq('owner_user_id', user.id)
      .maybeSingle();
    isCreator = Boolean(ownedOrg);
  }

  const enrolledCohortIds = new Set<string>();
  if (user && cohorts && cohorts.length > 0) {
    const cohortIds = cohorts.map((c) => c.id);
    const { data: enrolments } = await supabase
      .from('cohort_enrolments')
      .select('cohort_id')
      .eq('student_id', user.id)
      .in('cohort_id', cohortIds);
    for (const e of enrolments ?? []) {
      enrolledCohortIds.add(e.cohort_id);
    }
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <main className="mx-auto max-w-4xl px-6 py-10">
        <p className="text-sm text-neutral-500 dark:text-slate-400">
          <Link
            href={`/c/${org.slug}`}
            className="underline hover:text-neutral-900 dark:hover:text-white transition-colors"
          >
            {org.name}
          </Link>
        </p>

        {canceled && (
          <div className="mt-4 mb-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
            Checkout canceled — you have not been charged.
          </div>
        )}

        {course.cover_image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={course.cover_image_url}
            alt={course.title}
            className="w-full aspect-[16/9] object-cover rounded-xl mt-4 mb-6"
          />
        )}

        <h1 className="text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
          {course.title}
        </h1>
        {course.description && (
          <p className="mt-3 text-neutral-600 dark:text-slate-300 whitespace-pre-wrap">
            {course.description}
          </p>
        )}

        <h2 className="mt-10 mb-3 text-lg font-medium text-neutral-900 dark:text-white">
          Cohorts
        </h2>

        {list.length === 0 ? (
          <Card>
            <CardBody className="text-sm text-neutral-500 dark:text-slate-400">
              No open cohorts right now. Check back soon.
            </CardBody>
          </Card>
        ) : (
          <div className="space-y-3">
            {list.map((c) => {
              const isEnrolled = enrolledCohortIds.has(c.id);

              const cohortStart = new Date(c.start_date);
              cohortStart.setUTCHours(0, 0, 0, 0);
              const hasStarted = cohortStart.getTime() < today.getTime();

              return (
                <Card key={c.id}>
                  <CardBody className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-neutral-900 dark:text-white">
                        {c.name}
                      </div>
                      <div className="text-sm text-neutral-500 dark:text-slate-400">
                        {formatDate(c.start_date)} → {formatDate(c.end_date)}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <Badge variant="neutral">
                        {formatMoney(c.price_cents, c.currency)}
                      </Badge>

                      {isEnrolled ? (
                        <Link
                          href={`/learn/${c.id}`}
                          className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 no-underline transition-all"
                        >
                          ✓ Enrolled — go to cohort
                        </Link>
                      ) : hasStarted ? (
                        <button
                          type="button"
                          disabled
                          title="This cohort has already started"
                          className="inline-flex items-center justify-center rounded-lg bg-slate-200 px-4 py-2 text-sm font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-500 cursor-not-allowed"
                        >
                          Cohort already started
                        </button>
                      ) : isCreator ? (
                        <button
                          type="button"
                          disabled
                          title="Only students can enrol"
                          className="inline-flex items-center justify-center rounded-lg bg-slate-200 px-4 py-2 text-sm font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-500 cursor-not-allowed"
                        >
                          Students only
                        </button>
                      ) : (
                        <form action={startCheckout}>
                          <input type="hidden" name="cohort_id" value={c.id} />
                          <input type="hidden" name="org_slug" value={org.slug} />
                          <input
                            type="hidden"
                            name="course_slug"
                            value={course_slug}
                          />
                          <Button type="submit">Enrol</Button>
                        </form>
                      )}
                    </div>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}