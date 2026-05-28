import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, Badge } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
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

  // M3: cohorts for this course.
  const { data: cohorts } = await supabase
    .from('cohorts')
    .select('id, name, start_date, end_date, price_cents, currency, status')
    .eq('course_id', course.id)
    .eq('tenant_id', org.id)
    .order('start_date', { ascending: true });

  const cohortList = cohorts ?? [];

  return (
    <CreatorShell orgName={org.name}>
      <PageHeader
        title={course.title}
        description="Edit course details, manage lessons, and open cohorts."
        actions={
          <Link href="/dashboard">
            <Button variant="ghost">Back</Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-6">
        <Card>
          <CardHeader>
            <h2 className="font-medium">Course details</h2>
          </CardHeader>
          <CardBody>
            <CourseEditForm course={course} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="font-medium">Lessons</h2>
              <span className="text-xs text-neutral-500">
                Drag rows to reorder
              </span>
            </div>
          </CardHeader>
          <CardBody className="p-0">
            <form
              action={addLesson}
              className="px-5 py-4 border-b border-neutral-200 grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-3 items-end"
            >
              <input type="hidden" name="course_id" value={course.id} />
              <Field label="Add a lesson" htmlFor="title">
                <Input
                  id="title"
                  name="title"
                  required
                  maxLength={200}
                  placeholder="Lesson title"
                />
              </Field>
              <Field
                label="Drip day"
                htmlFor="drip_day"
                hint="Days after cohort start"
              >
                <Input
                  id="drip_day"
                  name="drip_day"
                  type="number"
                  min={0}
                  max={365}
                  required
                  defaultValue={0}
                />
              </Field>
              <Button type="submit">Add</Button>
            </form>
            <LessonList courseId={course.id} initial={lessons} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="font-medium">Cohorts</h2>
              {org.stripe_onboarded ? (
                <Link href={`/courses/${course.id}/cohorts/new`}>
                  <Button size="sm">Open a cohort</Button>
                </Link>
              ) : (
                <Link href="/onboarding/stripe">
                  <Button size="sm" variant="secondary">
                    Set up payments first
                  </Button>
                </Link>
              )}
            </div>
          </CardHeader>
          <CardBody className="p-0">
            {!org.stripe_onboarded ? (
              <p className="px-5 py-6 text-sm text-neutral-500">
                Connect Stripe to open paid cohorts.{' '}
                <Link href="/onboarding/stripe" className="underline">
                  Set up payments
                </Link>
                .
              </p>
            ) : cohortList.length === 0 ? (
              <p className="px-5 py-6 text-sm text-neutral-500">
                No cohorts yet. Open one to start enrolling students.
              </p>
            ) : (
              <ul className="divide-y divide-neutral-200">
                {cohortList.map((c) => (
                  <li
                    key={c.id}
                    className="px-5 py-3 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-neutral-500">
                        {formatDate(c.start_date)} → {formatDate(c.end_date)} ·{' '}
                        {formatMoney(c.price_cents, c.currency)}
                      </div>
                    </div>
                    <Badge
                      variant={
                        c.status === 'open'
                          ? 'success'
                          : c.status === 'draft'
                            ? 'neutral'
                            : 'info'
                      }
                    >
                      {c.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        {/* Share this with students once published */}
        {course.is_published && (
          <p className="text-sm text-neutral-500">
            Public page:{' '}
            <Link
              href={`/c/${course.slug}`}
              className="underline hover:text-neutral-900"
            >
              /c/{course.slug}
            </Link>
          </p>
        )}
      </div>
    </CreatorShell>
  );
}
