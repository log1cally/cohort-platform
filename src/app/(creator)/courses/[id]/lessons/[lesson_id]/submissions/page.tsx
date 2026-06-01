import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { PageHeader } from '@/components/shell';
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

  const { data: assignment } = await supabase
    .from('assignments')
    .select('id, prompt, rubric, allow_files')
    .eq('lesson_id', lesson_id)
    .eq('tenant_id', org.id)
    .maybeSingle();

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

  const studentIds = Array.from(new Set(submissions.map((s) => s.student_id)));
  const studentMap = new Map<
    string,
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
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
    <PageHeader
      title={`Submissions — ${lesson.title}`}
      description={
        course ? (
          <>
            Course:{' '}
            <span className="font-medium text-slate-800 dark:text-slate-300">
              {course.title}
            </span>
          </>
        ) : undefined
      }
      actions={
        <Link href={`/courses/${courseId}/lessons/${lesson_id}`}>
          <Button variant="ghost">Back to lesson</Button>
        </Link>
      }
    />

      {!assignment ? (
        <Card>
          <CardBody className="text-sm text-slate-600 dark:text-slate-400">
            This lesson has no assignment — nothing to review.
          </CardBody>
        </Card>
      ) : submissions.length === 0 ? (
        <Card>
          <CardBody className="text-sm text-slate-600 dark:text-slate-400">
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
                className="block group"
              >
                <Card className="hover:shadow-md dark:hover:shadow-none dark:hover:border-slate-700 transition">
                  <CardBody className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {student?.full_name ||
                            student?.email ||
                            s.student_id}
                        </div>
                        {student?.full_name && student?.email && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {student.email}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <StatusBadge status={s.status} />
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {formatDate(s.submitted_at)}
                        </span>
                      </div>
                    </div>

                    <div className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300 border-l-2 border-slate-200 dark:border-slate-700 pl-3 leading-relaxed">
                      {s.content_md}
                    </div>

                    {s.files && (
                      <div className="text-sm">
                        <a
                          href={s.files}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 underline decoration-blue-500/30 underline-offset-4 transition-colors"
                        >
                          <span>📎</span> View attachment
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
    </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string | null }) {
  const styles: Record<string, string> = {
    submitted:
      'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
    ai_drafted:
      'bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-300',
    approved:
      'bg-green-100 text-green-800 dark:bg-emerald-500/15 dark:text-emerald-300',
    needs_revision:
      'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  };
  const label = status ?? 'submitted';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
        styles[label] ??
        'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
      }`}
    >
      {label.replace('_', ' ')}
    </span>
  );
}