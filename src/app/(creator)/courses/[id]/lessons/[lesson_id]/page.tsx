import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { Button } from '@/components/ui/button';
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

  const { data: assignment } = await supabase
    .from('assignments')
    .select('id, prompt, rubric, allow_files')
    .eq('lesson_id', lessonId)
    .eq('tenant_id', org.id)
    .limit(1)
    .maybeSingle();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">

        {/* Header — inlined replacement for PageHeader, with explicit dark mode */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1 min-w-0">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {lesson.title}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              in{' '}
              <Link
                href={`/courses/${course.id}`}
                className="font-medium text-blue-600 underline decoration-blue-500/30 underline-offset-4 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
              >
                {course.title}
              </Link>
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <Link href={`/courses/${course.id}/lessons/${lessonId}/submissions`}>
              <button className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all duration-150 cursor-pointer">
                View submissions
              </button>
            </Link>
            <Link href={`/courses/${course.id}`}>
              <button className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all duration-150 cursor-pointer">
                Back to course
              </button>
            </Link>
          </div>
        </div>

        {/* Form & Section Grid */}
        <div className="grid grid-cols-1 gap-8">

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
          <div className="rounded-2xl bg-red-50/40 dark:bg-red-950/10 border border-red-200 dark:border-red-950/40">
            <div className="border-b border-red-200/60 px-6 py-4 dark:border-red-950/40">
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
                <button
                  type="submit"
                  className="inline-flex items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-500 active:scale-[0.98] transition-all duration-150 cursor-pointer w-full sm:w-auto"
                >
                  Delete lesson
                </button>
              </form>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}