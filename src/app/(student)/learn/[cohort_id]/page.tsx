import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Card, CardBody, Badge } from '@/components/ui/card';
import { formatDate } from '@/lib/utils';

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

  // Verify enrolment via RLS (cohort_enrolments policy: own rows only).
  const { data: enrolment } = await supabase
    .from('cohort_enrolments')
    .select('id, cohort_id')
    .eq('cohort_id', cohort_id)
    .eq('student_id', user.id)
    .maybeSingle();
  if (!enrolment) notFound();

  // Cohort + course (anon-readable for open cohorts of published courses;
  // also readable here because the student is enrolled — RLS doesn't gate
  // these reads on enrolment, just on publication status).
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

  // Fetch ALL lessons for this course as the OWNER would see them — we need
  // to render locked lessons too, not just unlocked ones. We bypass the
  // student RLS that hides locked lessons by reading lesson titles+drip_day
  // via a definer-style approach: a small RPC could be cleanest, but since
  // we only need title/drip_day/order_index (not content), we use a join
  // through enrolment which RLS allows.
  //
  // Simpler approach: read whatever the student RLS lets us see (only
  // unlocked) AND also compute the full list from the course separately
  // using the cohort start_date to derive locked rows client-side. We do
  // both — read unlocked lessons for titles, and use a public RPC for the
  // full skeleton. To keep this milestone simple we expose lesson skeletons
  // via the existing "anon read open cohorts of published courses" gate:
  // courses must be published; the skeleton query reads only id/title/
  // drip_day/order_index which is safe to show.
  //
  // ⇒ Add a SECURITY DEFINER function `list_cohort_lessons(cohort_id)` that
  // returns id, title, drip_day, order_index for all lessons of the cohort's
  // course IF the caller is enrolled. See migration in this milestone.
  const { data: lessons, error: lErr } = await supabase
    .rpc('list_cohort_lessons', { p_cohort_id: cohort_id })
    .returns<LessonRow[]>();

  if (lErr) {
    throw new Error(`Failed to load lessons: ${lErr.message}`);
  }

  const today = new Date();
  const start = new Date(cohort.start_date);
  const daysSinceStart = Math.floor(
    (today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );

  const rows = ((lessons ?? []) as LessonRow[]).slice().sort((a, b) => {
  if (a.drip_day !== b.drip_day) return a.drip_day - b.drip_day;
  return a.order_index - b.order_index;
  });

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto max-w-4xl px-6 py-3 flex items-center justify-between">
          <div className="font-semibold tracking-tight">{course?.title}</div>
          <Link href="/learn" className="text-sm underline">
            All cohorts
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold">{cohort.name}</h1>
          <p className="text-sm text-neutral-500 mt-1">
            {formatDate(cohort.start_date)} → {formatDate(cohort.end_date)}
            {daysSinceStart >= 0
              ? ` · day ${daysSinceStart + 1}`
              : ` · starts in ${Math.abs(daysSinceStart)} day${Math.abs(daysSinceStart) === 1 ? '' : 's'}`}
          </p>
        </div>

        {rows.length === 0 ? (
          <Card>
            <CardBody className="text-sm text-neutral-500">
              No lessons in this cohort yet.
            </CardBody>
          </Card>
        ) : (
          <ul className="space-y-2">
            {rows.map((l) => {
              const unlocked = daysSinceStart >= l.drip_day;
              const unlocksOn = new Date(start);
              unlocksOn.setDate(unlocksOn.getDate() + l.drip_day);
              return (
                <li key={l.id}>
                  {unlocked ? (
                    <Link href={`/learn/${cohort_id}/${l.id}`}>
                      <Card className="hover:shadow-md transition">
                        <CardBody className="flex items-center justify-between">
                          <div>
                            <div className="font-medium">{l.title}</div>
                            <div className="text-xs text-neutral-500">
                              Day {l.drip_day + 1}
                            </div>
                          </div>
                          <Badge variant="success">Open</Badge>
                        </CardBody>
                      </Card>
                    </Link>
                  ) : (
                    <Card className="opacity-60">
                      <CardBody className="flex items-center justify-between">
                        <div>
                          <div className="font-medium text-neutral-500">
                            🔒 {l.title}
                          </div>
                          <div className="text-xs text-neutral-500">
                            Unlocks {formatDate(unlocksOn.toISOString())}
                          </div>
                        </div>
                        <Badge variant="neutral">Locked</Badge>
                      </CardBody>
                    </Card>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
