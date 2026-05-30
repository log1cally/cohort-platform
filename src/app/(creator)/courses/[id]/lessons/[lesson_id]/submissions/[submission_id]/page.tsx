import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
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
    <CreatorShell orgName={org.name}>
      <PageHeader
        title="Review submission"
        description={
          lesson
            ? `${lesson.title}${cohort ? ` · ${cohort.name}` : ''}`
            : undefined
        }
        actions={
          <Link
            href={`/courses/${courseId}/lessons/${lesson_id}/submissions`}
          >
            <Button variant="ghost">Back to submissions</Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left column: student work */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <h2 className="font-medium">Student</h2>
                <span className="text-xs text-neutral-500">
                  {formatDate(submission.submitted_at)}
                </span>
              </div>
            </CardHeader>
            <CardBody>
              <div className="font-medium">
                {studentProfile?.full_name ||
                  studentProfile?.email ||
                  submission.student_id}
              </div>
              {studentProfile?.email && studentProfile?.full_name && (
                <div className="text-xs text-neutral-500">
                  {studentProfile.email}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="font-medium">Assignment prompt</h2>
            </CardHeader>
            <CardBody className="space-y-3 text-sm">
              <div className="whitespace-pre-wrap">{assignment.prompt}</div>
              {assignment.rubric && (
                <details>
                  <summary className="cursor-pointer text-neutral-600 text-xs">
                    Rubric
                  </summary>
                  <div className="mt-2 whitespace-pre-wrap text-neutral-700">
                    {assignment.rubric}
                  </div>
                </details>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="font-medium">Submission</h2>
            </CardHeader>
            <CardBody className="space-y-3 text-sm">
              <div className="whitespace-pre-wrap border-l-2 border-neutral-200 pl-3">
                {submission.content_md}
              </div>
              {submission.files && (
                <a
                  href={submission.files}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline hover:text-neutral-900"
                >
                  View attachment
                </a>
              )}
            </CardBody>
          </Card>
        </div>

        {/* Right column: review (client component) */}
        <SubmissionReview
          submissionId={submission.id}
          status={submission.status}
          aiFeedback={submission.ai_feedback}
          initialInstructorFeedback={submission.instructor_feedback ?? ''}
          approvedAt={submission.approved_at}
        />
      </div>
    </CreatorShell>
  );
}
