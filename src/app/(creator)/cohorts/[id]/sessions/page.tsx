import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { CopyButton } from '@/components/sessions/copy-button';

export const dynamic = 'force-dynamic';

export default async function CohortSessionsPage({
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

  const { data: sessions } = await supabase
    .from('live_sessions')
    .select(
      'id, title, description, scheduled_at, duration_min, zoom_join_url, zoom_start_url, created_at',
    )
    .eq('cohort_id', cohort_id)
    .eq('tenant_id', org.id)
    .order('scheduled_at', { ascending: true });

  const now = Date.now();
  const upcoming = (sessions ?? []).filter(
    (s) => new Date(s.scheduled_at).getTime() >= now,
  );
  const past = (sessions ?? []).filter(
    (s) => new Date(s.scheduled_at).getTime() < now,
  );

  return (
    <CreatorShell orgName={org.name}>
      <PageHeader
        title="Live sessions"
        description={
          course && cohort ? `${course.title} · ${cohort.name}` : undefined
        }
        actions={
          <Link
            href={`/courses/${courseId}/cohorts/${cohort_id}/sessions/new`}
          >
            <Button>Schedule session</Button>
          </Link>
        }
      />

      {(!sessions || sessions.length === 0) && (
        <Card>
          <CardBody className="text-sm text-neutral-500">
            No sessions scheduled yet.{' '}
            <Link
              href={`/courses/${courseId}/cohorts/${cohort_id}/sessions/new`}
              className="underline hover:text-neutral-900"
            >
              Schedule the first one
            </Link>
            .
          </CardBody>
        </Card>
      )}

      {upcoming.length > 0 && (
        <section className="space-y-3 mb-8">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-400">
            Upcoming
          </h2>
          <div className="space-y-3">
            {upcoming.map((s) => (
              <SessionCard key={s.id} session={s} />
            ))}
          </div>
        </section>
      )}

      {past.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-400">
            Past
          </h2>
          <div className="space-y-3">
            {past.map((s) => (
              <SessionCard key={s.id} session={s} isPast />
            ))}
          </div>
        </section>
      )}
    </CreatorShell>
  );
}

type SessionRow = {
  id: string;
  title: string;
  description: string | null;
  scheduled_at: string;
  duration_min: number;
  zoom_join_url: string | null;
  zoom_start_url: string | null;
};

function SessionCard({
  session,
  isPast,
}: {
  session: SessionRow;
  isPast?: boolean;
}) {
  const start = new Date(session.scheduled_at);
  const end = new Date(start.getTime() + session.duration_min * 60_000);

  return (
    <Card className={isPast ? 'opacity-60' : undefined}>
      <CardBody className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="font-medium">{session.title}</div>
            <div className="text-sm text-neutral-500">
              {start.toLocaleString()} → {end.toLocaleTimeString()}{' '}
              <span className="text-xs">({session.duration_min} min)</span>
            </div>
          </div>
        </div>

        {session.description && (
          <div className="text-sm text-neutral-700 whitespace-pre-wrap">
            {session.description}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          {session.zoom_start_url && !isPast && (
            <a
              href={session.zoom_start_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 no-underline"
            >
              Start meeting (host)
            </a>
          )}
          {session.zoom_join_url && (
            <a
              href={session.zoom_join_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:bg-neutral-50 no-underline"
            >
              Open join URL
            </a>
          )}
          {session.zoom_join_url && (
            <CopyButton text={session.zoom_join_url} label="Copy join URL" />
          )}
        </div>
      </CardBody>
    </Card>
  );
}
