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
            <Button className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 active:scale-[0.98] transition-all duration-150 cursor-pointer">
              Schedule session
            </Button>
          </Link>
        }
      />

      {(!sessions || sessions.length === 0) && (
        <Card className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-6 shadow-xl shadow-slate-200/50 dark:shadow-none">
          <CardBody className="text-sm text-slate-500 dark:text-slate-400">
            No sessions scheduled yet.{' '}
            <Link
              href={`/courses/${courseId}/cohorts/${cohort_id}/sessions/new`}
              className="font-medium text-blue-600 underline decoration-blue-500/30 underline-offset-4 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
            >
              Schedule the first one
            </Link>
            .
          </CardBody>
        </Card>
      )}

      {upcoming.length > 0 && (
        <section className="space-y-3 mb-8">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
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
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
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
    <Card className={`rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 overflow-hidden shadow-xl shadow-slate-200/50 dark:shadow-none transition-all duration-200 ${isPast ? 'opacity-60 dark:opacity-50' : ''}`}>
      <CardBody className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="font-bold text-lg text-slate-900 dark:text-white leading-snug">
              {session.title}
            </div>
            <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {start.toLocaleString()} → {end.toLocaleTimeString()}{' '}
              <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">({session.duration_min} min)</span>
            </div>
          </div>
        </div>

        {session.description && (
          <div className="text-sm text-slate-600 dark:text-slate-400 whitespace-pre-wrap flex-1 border-t border-slate-50 dark:border-slate-800/50 pt-3">
            {session.description}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          {session.zoom_start_url && !isPast && (
            <a
              href={session.zoom_start_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 active:scale-[0.98] transition-all no-underline duration-150 cursor-pointer"
            >
              Start meeting (host)
            </a>
          )}
          {session.zoom_join_url && (
            <a
              href={session.zoom_join_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all no-underline duration-150 cursor-pointer"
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