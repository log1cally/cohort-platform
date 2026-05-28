import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { CourseEditForm } from '@/components/courses/course-edit-form';
import { LessonList } from '@/components/courses/lesson-list';
import { addLesson } from '@/lib/actions/lessons';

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

  return (
    <CreatorShell orgName={org.name}>
      <PageHeader
        title={course.title}
        description="Edit course details and manage lessons."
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
      </div>
    </CreatorShell>
  );
}
