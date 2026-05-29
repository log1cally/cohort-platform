import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { createAdminClient } from '@/lib/supabase/admin';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

type FileEntry = { name: string; path: string; size: number };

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

  // Owner RLS on submissions reads all tenant rows.
  const { data: submissions } = await supabase
    .from('submissions')
    .select('id, student_id, content_md, files, created_at')
    .eq('lesson_id', lesson_id)
    .order('created_at', { ascending: false });

  const subs = submissions ?? [];

  // Pull student emails/names via the admin client (auth.users isn't
  // queryable through the user client). We only display this to the org
  // owner who already has read access to all tenant submissions.
  const studentIds = Array.from(new Set(subs.map((s) => s.student_id)));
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

  // Build signed URLs for each attached file (private bucket).
  const signedUrls: Record<string, string> = {};
  for (const s of subs) {
    const files = Array.isArray(s.files) ? (s.files as FileEntry[]) : [];
    for (const f of files) {
      const { data } = await supabase.storage
        .from('submission-files')
        .createSignedUrl(f.path, 60 * 60);
      if (data?.signedUrl) signedUrls[f.path] = data.signedUrl;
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

      {subs.length === 0 ? (
        <Card>
          <CardBody className="text-sm text-neutral-500">
            No submissions yet.
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-4">
          {subs.map((s) => {
            const student = studentMap.get(s.student_id);
            const files = Array.isArray(s.files)
              ? (s.files as FileEntry[])
              : [];
            return (
              <Card key={s.id}>
                <CardBody className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium">
                        {student?.full_name || student?.email || s.student_id}
                      </div>
                      {student?.full_name && student?.email && (
                        <div className="text-xs text-neutral-500">
                          {student.email}
                        </div>
                      )}
                    </div>
                    <div className="text-xs text-neutral-500">
                      {formatDate(s.created_at)}
                    </div>
                  </div>
                  <div className="whitespace-pre-wrap text-sm border-l-2 border-neutral-200 pl-3">
                    {s.content_md}
                  </div>
                  {files.length > 0 && (
                    <div className="text-sm">
                      <div className="font-medium mb-1">Attachments</div>
                      <ul className="space-y-1">
                        {files.map((f) => (
                          <li key={f.path}>
                            {signedUrls[f.path] ? (
                              <a
                                href={signedUrls[f.path]}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline hover:text-neutral-900"
                              >
                                {f.name}
                              </a>
                            ) : (
                              <span className="text-neutral-500">
                                {f.name} (link expired)
                              </span>
                            )}{' '}
                            <span className="text-xs text-neutral-500">
                              ({Math.round(f.size / 1024)} KB)
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </CreatorShell>
  );
}
