'use client';

import { useState, useTransition } from 'react';
import { markSessionAttended } from '@/lib/actions/student-activity';

export function AttendanceButton({
  sessionId,
  cohortId,
}: {
  sessionId: string;
  cohortId: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.set('live_session_id', sessionId);
    fd.set('cohort_id', cohortId);
    startTransition(async () => {
      try {
        await markSessionAttended(fd);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to mark attended');
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex-1 sm:flex-initial">
      <button
        type="submit"
        disabled={pending}
        className="w-full inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 disabled:opacity-50 transition-all"
      >
        {pending ? 'Marking…' : 'I attended (+20 pts)'}
      </button>
      {error && (
        <p className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>
      )}
    </form>
  );
}
