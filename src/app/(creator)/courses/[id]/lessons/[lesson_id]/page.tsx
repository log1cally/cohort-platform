import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { LessonEditForm } from '@/components/courses/lesson-edit-form';
import { AssignmentEditor } from '@/components/courses/assignment-editor';
import { deleteLesson } from '@/lib/actions/lessons';

export const dynamic = 'force-dynamic';

export default async function LessonEditPage({
  params,
}: {
  params: Promise<{ id: string; lesson_id: string }>;
}) {
  const { id: courseId, lesson_id: lessonId } = await params;
  const { supabase, org } = await requireCreator();

  const { data: lesson } = await supabase
    .from('lessons')
    .select('*')
    .eq('id', lessonId)
    .eq('course_id', courseId)
    .eq('tenant_id', org.id)
    .single();
  if (!lesson) notFound();

  const { data: course } = await supabase
    .from('courses')
    .select('id, title')
    .eq('id', courseId)
    .eq('tenant_id', org.id)
    .single();
  if (!course) notFound();

  // Schema doesn't enforce unique(lesson_id) on assignments — we treat the
  // first row as "the" assignment and the editor enforces one per lesson.
  const { data: assignment } = await supabase
    .from('assignments')
    .select('id, prompt, rubric, allow_files')
    .eq('lesson_id', lessonId)
    .eq('tenant_id', org.id)
    .limit(1)
    .maybeSingle();

  return (
    <CreatorShell orgName={org.name}>
      <PageHeader
        title={lesson.title}
        description={
          <>
            in{' '}
            <Link
              href={`/courses/${course.id}`}
              className="underline hover:text-neutral-900"
            >
              {course.title}
            </Link>
          </>
        }
        actions={
          <div className="flex items-center gap-2">
            <Link href={`/courses/${course.id}/lessons/${lessonId}/submissions`}>
              <Button variant="ghost">View submissions</Button>
            </Link>
            <Link href={`/courses/${course.id}`}>
              <Button variant="ghost">Back to course</Button>
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6">
        <Card>
          <CardHeader>
            <h2 className="font-medium">Lesson content</h2>
          </CardHeader>
          <CardBody>
            <LessonEditForm
              lesson={{
                id: lesson.id,
                course_id: course.id,
                title: lesson.title,
                content_md: lesson.content_md,
                video_url: lesson.video_url,
                drip_day: lesson.drip_day,
              }}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-medium">Assignment</h2>
          </CardHeader>
          <CardBody>
            <AssignmentEditor
              lessonId={lesson.id}
              courseId={course.id}
              assignment={assignment ?? null}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-medium text-red-700">Danger zone</h2>
          </CardHeader>
          <CardBody>
            <form
              action={deleteLesson}
              className="flex items-center justify-between gap-3"
            >
              <input type="hidden" name="id" value={lesson.id} />
              <input type="hidden" name="course_id" value={course.id} />
              <p className="text-sm text-neutral-600">
                Delete this lesson and its assignment.
              </p>
              <Button variant="danger" type="submit">
                Delete lesson
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </CreatorShell>
  );
}
