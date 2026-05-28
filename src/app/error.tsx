'use client';

import { useEffect } from 'react';

/**
 * Root error boundary. Catches errors thrown during rendering and from
 * server actions bound directly to forms (createCourse, addLesson,
 * deleteLesson, deleteCourse), which throw rather than return a result.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log for observability; swap for your logger in production.
    console.error(error);
  }, [error]);

  return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center px-6">
      <div className="max-w-md w-full rounded-lg border border-neutral-200 bg-white shadow-sm p-6 text-center">
        <h1 className="text-lg font-semibold text-neutral-900">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm text-neutral-600">
          {error.message || 'An unexpected error occurred.'}
        </p>
        <div className="mt-5 flex items-center justify-center gap-2">
          <button
            onClick={reset}
            className="inline-flex items-center justify-center rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-neutral-800"
          >
            Try again
          </button>
          <a
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-900 transition hover:bg-neutral-50"
          >
            Back to dashboard
          </a>
        </div>
      </div>
    </div>
  );
}
