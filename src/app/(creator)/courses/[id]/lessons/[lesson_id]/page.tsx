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
          <span className="text-slate-500 dark:text-slate-400">
            in{' '}
            <Link
              href={`/courses/${course.id}`}
              className="font-medium text-blue-600 underline decoration-blue-500/30 underline-offset-4 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
            >
              {course.title}
            </Link>
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            <Link href={`/courses/${course.id}/lessons/${lessonId}/submissions`}>
              <Button variant="ghost" className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all duration-150 cursor-pointer">
                View submissions
              </Button>
            </Link>
            <Link href={`/courses/${course.id}`}>
              <Button variant="ghost" className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all duration-150 cursor-pointer">
                Back to course
              </Button>
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-8 mt-6">
        
        {/* Card 1: Lesson Content */}
        <div className="rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
          <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Lesson content</h2>
          </div>
          <div className="p-6">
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
          </div>
        </div>

        {/* Card 2: Assignment */}
        <div className="rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
          <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Assignment</h2>
          </div>
          <div className="p-6">
            <AssignmentEditor
              lessonId={lesson.id}
              courseId={course.id}
              assignment={assignment ?? null}
            />
          </div>
        </div>

        {/* Card 3: Danger Zone */}
        <div className="rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-red-100 dark:border-red-950/40 bg-red-50/10 dark:bg-red-950/10">
          <div className="border-b border-red-100/50 px-6 py-4 dark:border-red-950/40">
            <h2 className="text-lg font-bold text-red-700 dark:text-red-400">Danger zone</h2>
          </div>
          <div className="p-6">
            <form
              action={deleteLesson}
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
            >
              <input type="hidden" name="id" value={lesson.id} />
              <input type="hidden" name="course_id" value={course.id} />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Delete this lesson and its assignment. This action cannot be undone.
              </p>
              <Button 
                variant="danger" 
                type="submit"
                className="inline-flex items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-500 active:scale-[0.98] transition-all duration-150 cursor-pointer w-full sm:w-auto"
              >
                Delete lesson
              </Button>
            </form>
          </div>
        </div>

      </div>
    </CreatorShell>
  );
}