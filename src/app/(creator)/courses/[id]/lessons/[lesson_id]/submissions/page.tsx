import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { createAdminClient } from '@/lib/supabase/admin';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function LessonSubmissionsPage({
  params,
}: {
  params: Promise<{ id: string; lesson_id: string }>;
}) {
  const { id: courseId, lesson_id } = await params;
  const { supabase, org } = await requireCreator();

  // Confirm the lesson belongs to this org's course.
  const { data: lesson } = await supabase
    .from('lessons')
    .select('id, title, course_id, tenant_id, drip_day')
    .eq('id', lesson_id)
    .eq('tenant_id', org.id)
    .maybeSingle();
  if (!lesson) notFound();

  const { data: course } = await supabase
    .from('courses')
    .select('id, title')
    .eq('id', courseId)
    .eq('tenant_id', org.id)
    .maybeSingle();

  // Find the assignment for this lesson (if any). Submissions are keyed by
  // assignment_id, not lesson_id.
  const { data: assignment } = await supabase
    .from('assignments')
    .select('id, prompt, rubric, allow_files')
    .eq('lesson_id', lesson_id)
    .eq('tenant_id', org.id)
    .maybeSingle();

  // Pull submissions via the assignment. Owner RLS lets us see all rows in
  // our tenant. Use submitted_at (the actual column) for ordering.
  const submissions = assignment
    ? (
        await supabase
          .from('submissions')
          .select(
            'id, student_id, content_md, files, status, submitted_at, approved_at',
          )
          .eq('assignment_id', assignment.id)
          .order('submitted_at', { ascending: false })
      ).data ?? []
    : [];

  // Pull student emails/names via the admin client (auth.users isn't
  // queryable through the user client). Only the org owner is here so
  // exposing tenant student profiles is fine.
  const studentIds = Array.from(new Set(submissions.map((s) => s.student_id)));
  const studentMap = new Map
  <string,
    { email: string | null; full_name: string | null }
  >();
  if (studentIds.length > 0) {
    const admin = createAdminClient();
    const { data: profiles } = await admin
      .from('profiles')
      .select('id, email, full_name')
      .in('id', studentIds);
    for (const p of profiles ?? []) {
      studentMap.set(p.id, { email: p.email, full_name: p.full_name });
    }
  }

  return (
    <CreatorShell orgName={org.name}>
      <PageHeader
        title={`Submissions — ${lesson.title}`}
        description={course ? `Course: ${course.title}` : undefined}
        actions={
          <Link href={`/courses/${courseId}/lessons/${lesson_id}`}>
            <Button variant="ghost">Back to lesson</Button>
          </Link>
        }
      />

      {!assignment ? (
        <Card>
          <CardBody className="text-sm text-neutral-500">
            This lesson has no assignment — nothing to review.
          </CardBody>
        </Card>
      ) : submissions.length === 0 ? (
        <Card>
          <CardBody className="text-sm text-neutral-500">
            No submissions yet.
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-4">
          {submissions.map((s) => {
            const student = studentMap.get(s.student_id);
            return (
              <Link
                key={s.id}
                href={`/courses/${courseId}/lessons/${lesson_id}/submissions/${s.id}`}
                className="block"
              >
                <Card className="hover:shadow-md transition">
                  <CardBody className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-medium">
                          {student?.full_name ||
                            student?.email ||
                            s.student_id}
                        </div>
                        {student?.full_name && student?.email && (
                          <div className="text-xs text-neutral-500">
                            {student.email}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={s.status} />
                        <span className="text-xs text-neutral-500">
                          {formatDate(s.submitted_at)}
                        </span>
                      </div>
                    </div>

                    <div className="whitespace-pre-wrap text-sm border-l-2 border-neutral-200 pl-3">
                      {s.content_md}
                    </div>

                    {s.files && (
                      <div className="text-sm">
                        <a
                          href={s.files}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline hover:text-neutral-900"
                        >
                          View attachment
                        </a>
                      </div>
                    )}
                  </CardBody>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </CreatorShell>
  );
}

function StatusBadge({ status }: { status: string | null }) {
  const styles: Record<string, string> = {
    submitted: 'bg-blue-100 text-blue-800',
    ai_drafted: 'bg-purple-100 text-purple-800',
    approved: 'bg-green-100 text-green-800',
    needs_revision: 'bg-amber-100 text-amber-800',
  };
  const label = status ?? 'submitted';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
        styles[label] ?? 'bg-neutral-200 text-neutral-700'
      }`}
    >
      {label.replace('_', ' ')}
    </span>
  );
}