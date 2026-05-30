import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { scheduleLiveSession } from '@/lib/actions/live-sessions';

export const dynamic = 'force-dynamic';

export default async function NewLiveSessionPage({
  params,
}: {
  params: Promise<{ id: string; cohort_id: string }>;
}) {
  const { id: courseId, cohort_id } = await params;
  const { supabase, org } = await requireCreator();

  const { data: cohort } = await supabase
    .from('cohorts')
    .select('id, name, course_id')
    .eq('id', cohort_id)
    .eq('tenant_id', org.id)
    .maybeSingle();
  if (!cohort || cohort.course_id !== courseId) notFound();

  const { data: course } = await supabase
    .from('courses')
    .select('id, title')
    .eq('id', courseId)
    .eq('tenant_id', org.id)
    .maybeSingle();

  // Default the form to "tomorrow at 14:00 local" as a sensible starting
  // value. Renders in the browser's local timezone via datetime-local.
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(14, 0, 0, 0);
  const defaultDateTime = toLocalDateTimeInputValue(tomorrow);

  return (
    <CreatorShell orgName={org.name}>
      <PageHeader
        title="Schedule live session"
        description={
          course && cohort ? `${course.title} · ${cohort.name}` : undefined
        }
        actions={
          <Link
            href={`/courses/${courseId}/cohorts/${cohort_id}/sessions`}
          >
            <Button variant="ghost">Back to sessions</Button>
          </Link>
        }
      />

      <Card className="max-w-2xl">
        <CardBody>
          <form action={scheduleLiveSession} className="space-y-4">
            <input type="hidden" name="course_id" value={courseId} />
            <input type="hidden" name="cohort_id" value={cohort_id} />

            <div>
              <label
                htmlFor="title"
                className="block text-sm font-medium text-neutral-700 mb-1"
              >
                Title
              </label>
              <input
                id="title"
                name="title"
                type="text"
                required
                minLength={2}
                maxLength={200}
                placeholder="Week 1 Q&A"
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="scheduled_at"
                  className="block text-sm font-medium text-neutral-700 mb-1"
                >
                  Date &amp; time
                </label>
                <input
                  id="scheduled_at"
                  name="scheduled_at"
                  type="datetime-local"
                  required
                  defaultValue={defaultDateTime}
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900"
                />
                <p className="mt-1 text-xs text-neutral-500">
                  In your local timezone. Converted to UTC for Zoom.
                </p>
              </div>

              <div>
                <label
                  htmlFor="duration_min"
                  className="block text-sm font-medium text-neutral-700 mb-1"
                >
                  Duration (minutes)
                </label>
                <input
                  id="duration_min"
                  name="duration_min"
                  type="number"
                  required
                  min={5}
                  max={480}
                  defaultValue={60}
                  inputMode="numeric"
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900"
                />
                <p className="mt-1 text-xs text-neutral-500">5-480 minutes.</p>
              </div>
            </div>

            <div>
              <label
                htmlFor="description"
                className="block text-sm font-medium text-neutral-700 mb-1"
              >
                Description (optional)
              </label>
              <textarea
                id="description"
                name="description"
                rows={4}
                maxLength={2000}
                placeholder="Agenda, what students should bring, etc."
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="submit"
                className="flex-1 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
              >
                Schedule &amp; create Zoom meeting
              </button>
              <Link
                href={`/courses/${courseId}/cohorts/${cohort_id}/sessions`}
                className="flex-1 rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-center hover:bg-neutral-50"
              >
                Cancel
              </Link>
            </div>

            <p className="text-xs text-neutral-500">
              A Zoom meeting is created via Server-to-Server OAuth on your
              connected Zoom account. The join URL is saved to this cohort.
            </p>
          </form>
        </CardBody>
      </Card>
    </CreatorShell>
  );
}

/**
 * Convert a Date to the value format expected by <input type="datetime-local">,
 * which is "YYYY-MM-DDTHH:mm" in LOCAL time (no zone, no seconds).
 */
function toLocalDateTimeInputValue(d: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}
