'use client';

import { useState, useTransition } from 'react';
import { markLessonComplete } from '@/lib/actions/student-activity';

export function CompleteLessonButton({
  lessonId,
  cohortId,
  alreadyCompleted,
}: {
  lessonId: string;
  cohortId: string;
  alreadyCompleted: boolean;
}) {
  const [done, setDone] = useState(alreadyCompleted);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.set('lesson_id', lessonId);
    fd.set('cohort_id', cohortId);
    startTransition(async () => {
      try {
        await markLessonComplete(fd);
        setDone(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to mark complete');
      }
    });
  }

  if (done) {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400">
        <span aria-hidden>✓</span> Lesson complete
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-all"
      >
        {pending ? 'Marking…' : 'Mark lesson complete (+10 pts)'}
      </button>
      {error && (
        <p className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>
      )}
    </form>
  );
}
