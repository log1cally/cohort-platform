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

  // Existing submission — fetch instructor_feedback, status, approved_at
  // so we can render the approved feedback block when applicable.
  const { data: submission } = assignment
    ? await supabase
        .from('submissions')
        .select(
          'id, content_md, files, status, instructor_feedback, approved_at',
        )
        .eq('assignment_id', assignment.id)
        .eq('student_id', user.id)
        .maybeSingle()
    : { data: null };

  const { data: completion } = await supabase
    .from('lesson_completions')
    .select('id')
    .eq('cohort_id', cohort_id)
    .eq('lesson_id', lesson_id)
    .eq('student_id', user.id)
    .maybeSingle();
  const alreadyCompleted = Boolean(completion);

  const isApproved = submission?.status === 'approved';
  const isRevisionRequested = submission?.status === 'needs_revision';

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
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-bold">Assignment</h2>
              {submission?.status && (
                <SubmissionStatusBadge status={submission.status} />
              )}
            </div>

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

            {/* ──────────────────────────────────────────────────────────
                APPROVED FEEDBACK BLOCK (new in v1.1)
                Shown only when the instructor has approved the submission.
                Renders the feedback alongside the (read-only) submission
                so the student can re-read both anytime.
                ────────────────────────────────────────────────────────── */}
            {isApproved && submission?.instructor_feedback && (
              <div className="space-y-3">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <h3 className="text-sm font-semibold text-emerald-900 dark:text-emerald-300">
                      Instructor feedback
                    </h3>
                    {submission.approved_at && (
                      <span className="text-xs text-emerald-700 dark:text-emerald-400">
                        Approved{' '}
                        {new Date(submission.approved_at).toLocaleDateString(
                          undefined,
                          { month: 'short', day: 'numeric', year: 'numeric' },
                        )}
                      </span>
                    )}
                  </div>
                  <div className="whitespace-pre-wrap text-sm text-emerald-900 dark:text-emerald-100 leading-relaxed">
                    {submission.instructor_feedback}
                  </div>
                </div>

                <details className="text-sm">
                  <summary className="cursor-pointer text-slate-600 dark:text-slate-400">
                    Your submission
                  </summary>
                  <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-4 py-3">
                    <div className="whitespace-pre-wrap text-sm text-slate-900 dark:text-slate-100">
                      {submission.content_md}
                    </div>
                    {submission.files && (
                      <a
                        href={submission.files}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block mt-3 text-sm font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 underline decoration-blue-500/30 underline-offset-4"
                      >
                        View attachment
                      </a>
                    )}
                  </div>
                </details>
              </div>
            )}

            {/* ──────────────────────────────────────────────────────────
                REVISION REQUESTED BLOCK
                Shown when the instructor sent it back for revision. The
                instructor_feedback here is the revision request note.
                The form below stays editable so the student can resubmit.
                ────────────────────────────────────────────────────────── */}
            {isRevisionRequested && submission?.instructor_feedback && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-300 mb-2">
                  Revision requested
                </h3>
                <div className="whitespace-pre-wrap text-sm text-amber-900 dark:text-amber-100 leading-relaxed">
                  {submission.instructor_feedback}
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-400 mt-2">
                  Update your submission below and re-submit.
                </p>
              </div>
            )}

            {/* The form stays visible unless the submission is approved.
                Approved → read-only via the feedback block above.
                Not yet approved → editable so the student can submit/revise. */}
            {!isApproved && (
              <SubmissionForm
                lessonId={lesson.id}
                cohortId={cohort_id}
                allowFiles={Boolean(assignment.allow_files)}
                initialContent={submission?.content_md ?? ''}
                initialFiles={submission?.files ?? null}
                alreadySubmitted={Boolean(submission)}
              />
            )}
          </section>
        ) : (
          <div className="pt-2">
            <CompleteLessonButton
              lessonId={lesson.id}
              cohortId={cohort_id}
              alreadyCompleted={alreadyCompleted}
            />
          </div>
        )}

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

/**
 * Inline status badge — matches the M5p1 review page badge but rendered
 * student-side. Tells the student where in the review pipeline their
 * submission is.
 */
function SubmissionStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    submitted: 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
    ai_drafted: 'bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-300',
    approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
    needs_revision: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  };
  const labels: Record<string, string> = {
    submitted: 'Submitted',
    ai_drafted: 'Under review',         // student doesn't need to know it's "AI drafted"
    approved: 'Approved',
    needs_revision: 'Needs revision',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
        styles[status] ?? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
      }`}
    >
      {labels[status] ?? status}
    </span>
  );
}