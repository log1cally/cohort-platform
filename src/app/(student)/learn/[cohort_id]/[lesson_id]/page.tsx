import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { SubmissionForm } from '@/components/learn/submission-form';
import { CompleteLessonButton } from '@/components/learn/complete-lesson-button';

export const dynamic = 'force-dynamic';

export default async function LessonDetailPage({
  params,
}: {
  params: Promise<{ cohort_id: string; lesson_id: string }>;
}) {
  const { cohort_id, lesson_id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/login?redirectTo=/learn/${cohort_id}/${lesson_id}`);
  }

  const { data: lesson } = await supabase
    .from('lessons')
    .select('id, title, content_md, video_url, drip_day, order_index, course_id')
    .eq('id', lesson_id)
    .maybeSingle();
  if (!lesson) notFound();

  const { data: assignment } = await supabase
    .from('assignments')
    .select('id, prompt, rubric, allow_files')
    .eq('lesson_id', lesson_id)
    .maybeSingle();

  // Existing submission for pre-fill (M4).
  const { data: submission } = assignment
    ? await supabase
        .from('submissions')
        .select('id, content_md, files')
        .eq('assignment_id', assignment.id)
        .eq('student_id', user.id)
        .maybeSingle()
    : { data: null };

  // M6: has this student already marked the lesson complete?
  const { data: completion } = await supabase
    .from('lesson_completions')
    .select('id')
    .eq('cohort_id', cohort_id)
    .eq('lesson_id', lesson_id)
    .eq('student_id', user.id)
    .maybeSingle();
  const alreadyCompleted = Boolean(completion);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 py-3 flex items-center justify-between">
          <Link
            href={`/learn/${cohort_id}`}
            className="text-sm font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 underline decoration-blue-500/30 underline-offset-4"
          >
            ← Back to cohort
          </Link>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Day {lesson.drip_day + 1}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-8 space-y-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
          {lesson.title}
        </h1>

        {lesson.video_url && (
          <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
            <iframe
              src={lesson.video_url}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full"
              title={lesson.title}
            />
          </div>
        )}

        {lesson.content_md && (
          <article className="prose prose-slate dark:prose-invert max-w-none whitespace-pre-wrap">
            {lesson.content_md}
          </article>
        )}

        {assignment ? (
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-bold">Assignment</h2>
            <div className="whitespace-pre-wrap text-sm">
              {assignment.prompt}
            </div>
            {assignment.rubric && (
              <details className="text-sm">
                <summary className="cursor-pointer text-slate-600 dark:text-slate-400">
                  Rubric
                </summary>
                <div className="mt-2 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                  {assignment.rubric}
                </div>
              </details>
            )}

            <SubmissionForm
              lessonId={lesson.id}
              cohortId={cohort_id}
              allowFiles={Boolean(assignment.allow_files)}
              initialContent={submission?.content_md ?? ''}
              initialFiles={submission?.files ?? null}
              alreadySubmitted={Boolean(submission)}
            />
          </section>
        ) : (
          // No assignment — show the explicit "mark complete" button for
          // lessons that are content-only.
          <div className="pt-2">
            <CompleteLessonButton
              lessonId={lesson.id}
              cohortId={cohort_id}
              alreadyCompleted={alreadyCompleted}
            />
          </div>
        )}

        {/* If there IS an assignment, the mark-complete button still shows
            in addition, so reviewing-but-not-yet-submitting students can
            register progress. */}
        {assignment && (
          <div className="pt-2">
            <CompleteLessonButton
              lessonId={lesson.id}
              cohortId={cohort_id}
              alreadyCompleted={alreadyCompleted}
            />
          </div>
        )}
      </main>
    </div>
  );
}
