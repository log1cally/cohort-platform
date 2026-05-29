import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { SubmissionForm } from '@/components/learn/submission-form';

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

  // RLS on `lessons` only allows reading when is_lesson_unlocked. So if
  // this query returns nothing, either the lesson doesn't exist, the user
  // isn't enrolled, or the drip date hasn't arrived. All three → 404.
  const { data: lesson } = await supabase
    .from('lessons')
    .select('id, title, content_md, video_url, drip_day, order_index, course_id')
    .eq('id', lesson_id)
    .maybeSingle();
  if (!lesson) notFound();

  // Assignment for this lesson (also RLS-gated by drip).
  const { data: assignment } = await supabase
    .from('assignments')
    .select('id, prompt, rubric, allow_files')
    .eq('lesson_id', lesson_id)
    .maybeSingle();

  // The student's existing submission, if any.
  const { data: submission } = await supabase
    .from('submissions')
    .select('id, content_md, files')
    .eq('lesson_id', lesson_id)
    .eq('student_id', user.id)
    .maybeSingle();

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto max-w-3xl px-6 py-3 flex items-center justify-between">
          <Link
            href={`/learn/${cohort_id}`}
            className="text-sm underline"
          >
            ← Back to cohort
          </Link>
          <span className="text-xs text-neutral-500">
            Day {lesson.drip_day + 1}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-8 space-y-6">
        <h1 className="text-3xl font-semibold tracking-tight">
          {lesson.title}
        </h1>

        {lesson.video_url && (
          <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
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
          <article className="prose prose-neutral max-w-none whitespace-pre-wrap">
            {lesson.content_md}
          </article>
        )}

        {assignment && (
          <Card>
            <CardHeader>
              <h2 className="font-medium">Assignment</h2>
            </CardHeader>
            <CardBody className="space-y-4">
              <div className="whitespace-pre-wrap text-sm">
                {assignment.prompt}
              </div>
              {assignment.rubric && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-neutral-600">
                    Rubric
                  </summary>
                  <div className="mt-2 whitespace-pre-wrap text-neutral-700">
                    {assignment.rubric}
                  </div>
                </details>
              )}

              <SubmissionForm
                lessonId={lesson.id}
                cohortId={cohort_id}
                allowFiles={Boolean(assignment.allow_files)}
                initialContent={submission?.content_md ?? ''}
                initialFiles={
                  Array.isArray(submission?.files)
                    ? (submission!.files as {
                        name: string;
                        path: string;
                        size: number;
                      }[])
                    : []
                }
                alreadySubmitted={Boolean(submission)}
              />
            </CardBody>
          </Card>
        )}
      </main>
    </div>
  );
}
