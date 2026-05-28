import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Card, CardBody, Badge } from '@/components/ui/card';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/**
 * Minimal student home. Lists the cohorts the signed-in user is enrolled in.
 * After paying, Stripe sends them here (?enrolled=1). The enrolment row is
 * created by the webhook, which may land a moment after redirect — so we
 * show a gentle "processing" note if nothing is there yet.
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

  // Enrolments visible via RLS ("students read own enrolments").
  const { data: rows } = await supabase
    .from('cohort_enrolments')
    .select(
      'id, enrolled_at, cohort:cohorts(id, name, start_date, end_date, status, course:courses(title, slug))',
    )
    .eq('student_id', user.id)
    .order('enrolled_at', { ascending: false });

  const enrolments = rows ?? [];

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto max-w-4xl px-6 py-3 font-semibold tracking-tight">
          My learning
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-8">
        {enrolled && enrolments.length === 0 && (
          <div className="mb-6 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            Payment received — setting up your enrolment. Refresh in a moment
            if it doesn&apos;t appear.
          </div>
        )}

        {enrolments.length === 0 ? (
          <Card>
            <CardBody className="text-sm text-neutral-500">
              You&apos;re not enrolled in any cohorts yet.
            </CardBody>
          </Card>
        ) : (
          <div className="space-y-3">
            {enrolments.map((e) => {
              const cohort = Array.isArray(e.cohort) ? e.cohort[0] : e.cohort;
              const course = cohort
                ? Array.isArray(cohort.course)
                  ? cohort.course[0]
                  : cohort.course
                : null;
              return (
                <Card key={e.id}>
                  <CardBody className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium">{course?.title}</div>
                      <div className="text-sm text-neutral-500">
                        {cohort?.name}
                        {cohort &&
                          ` · ${formatDate(cohort.start_date)} → ${formatDate(cohort.end_date)}`}
                      </div>
                    </div>
                    <Badge variant="success">{cohort?.status}</Badge>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}

        <p className="mt-8 text-sm text-neutral-500">
          <Link href="/" className="underline hover:text-neutral-900">
            Browse more courses
          </Link>
        </p>
      </main>
    </div>
  );
}
