import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { createAdminClient } from '@/lib/supabase/admin';
import { formatDate } from '@/lib/utils';
import { SubmissionReview } from '@/components/submissions/submission-review';

export const dynamic = 'force-dynamic';

export default async function SubmissionReviewPage({
  params,
}: {
  params: Promise<{ id: string; lesson_id: string; submission_id: string }>;
}) {
  const { id: courseId, lesson_id, submission_id } = await params;
  const { supabase, org } = await requireCreator();

  // Tenant-scoped submission lookup. RLS would also enforce this; the
  // explicit eq makes the missing-row case render as 404.
  const { data: submission } = await supabase
    .from('submissions')
    .select(
      'id, student_id, assignment_id, cohort_id, content_md, files, ai_feedback, instructor_feedback, status, submitted_at, approved_at',
    )
    .eq('id', submission_id)
    .eq('tenant_id', org.id)
    .maybeSingle();
  if (!submission) notFound();

  // Defence in depth: verify the submission really does belong to this
  // lesson via its assignment.
  const { data: assignment } = await supabase
    .from('assignments')
    .select('id, prompt, rubric, lesson_id')
    .eq('id', submission.assignment_id)
    .eq('tenant_id', org.id)
    .maybeSingle();
  if (!assignment || assignment.lesson_id !== lesson_id) notFound();

  const { data: lesson } = await supabase
    .from('lessons')
    .select('id, title')
    .eq('id', lesson_id)
    .eq('tenant_id', org.id)
    .maybeSingle();

  // Student profile via admin (auth.users-tied; org owner can see this).
  const admin = createAdminClient();
  const { data: studentProfile } = await admin
    .from('profiles')
    .select('id, email, full_name')
    .eq('id', submission.student_id)
    .maybeSingle();

  const { data: cohort } = await supabase
    .from('cohorts')
    .select('id, name')
    .eq('id', submission.cohort_id)
    .maybeSingle();

 return (
  <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <PageHeader
        title="Review submission"
        description={
          lesson ? (
            <>
              {lesson.title}
              {cohort && (
                <>
                  {' '}
                  ·{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {cohort.name}
                  </span>
                </>
              )}
            </>
          ) : undefined
        }
        actions={
          <Link
            href={`/courses/${courseId}/lessons/${lesson_id}/submissions`}
          >
            <Button
              variant="ghost"
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all duration-150 cursor-pointer"
            >
              Back to submissions
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mt-6">
        {/* Left column: student work */}
        <div className="space-y-6">
          
          {/* Card: Student Details */}
          <div className="rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
            <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Student</h2>
                <span className="text-xs font-medium text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 rounded">
                  {formatDate(submission.submitted_at)}
                </span>
              </div>
            </div>
            <div className="p-6 space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white">
                {studentProfile?.full_name ||
                  studentProfile?.email ||
                  submission.student_id}
              </div>
              {studentProfile?.email && studentProfile?.full_name && (
                <div className="text-sm text-slate-500 dark:text-slate-400">
                  {studentProfile.email}
                </div>
              )}
            </div>
          </div>

          {/* Card: Assignment Prompt */}
          <div className="rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
            <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Assignment prompt</h2>
            </div>
            <div className="p-6 space-y-4 text-sm text-slate-600 dark:text-slate-400">
              <div className="whitespace-pre-wrap leading-relaxed">{assignment.prompt}</div>
              {assignment.rubric && (
                <details className="group border-t border-slate-100 dark:border-slate-800 pt-3">
                  <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 list-none flex items-center gap-1.5 transition-colors">
                    <span className="transition-transform group-open:rotate-90">▶</span> Rubric
                  </summary>
                  <div className="mt-3 whitespace-pre-wrap text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/40 p-4 rounded-xl border border-slate-100 dark:border-slate-800/60 leading-relaxed">
                    {assignment.rubric}
                  </div>
                </details>
              )}
            </div>
          </div>

          {/* Card: Submission Content */}
          <div className="rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
            <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Submission</h2>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="whitespace-pre-wrap border-l-2 border-slate-200 dark:border-slate-700 pl-4 text-slate-700 dark:text-slate-300 leading-relaxed">
                {submission.content_md}
              </div>
              {submission.files && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <a
                    href={submission.files}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 underline decoration-blue-500/30 underline-offset-4 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                  >
                    <span>📎</span> View attachment
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right column: review (client component) */}
        <SubmissionReview
          submissionId={submission.id}
          status={submission.status}
          aiFeedback={submission.ai_feedback}
          initialInstructorFeedback={submission.instructor_feedback ?? ''}
          approvedAt={submission.approved_at}
          courseId={courseId}
          lessonId={lesson_id}
        />
      </div>
    </div>
  </div>
);
}