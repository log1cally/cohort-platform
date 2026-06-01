'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  saveDraft,
  approveSubmission,
  requestRevision,
} from '@/lib/actions/feedback';
import { redraftAiFeedback } from '@/lib/actions/ai-draft';

type Props = {
  submissionId: string;
  status: string | null;
  aiFeedback: string | null;
  initialInstructorFeedback: string;
  approvedAt: string | null;
  courseId: string;       // NEW — needed to build redirect URL
  lessonId: string;       // NEW — needed to build redirect URL
};

export function SubmissionReview({
  submissionId,
  status,
  aiFeedback,
  initialInstructorFeedback,
  approvedAt,
  courseId,
  lessonId,
}: Props) {
  const router = useRouter();
  const [feedback, setFeedback] = useState(initialInstructorFeedback);
  const [message, setMessage] = useState<
    { type: 'success' | 'error'; text: string } | null
  >(null);
  const [pending, startTransition] = useTransition();
  const [aiPending, startAiTransition] = useTransition();
  const isApproved = status === 'approved';

  // The submissions-list URL — where we'll redirect after Approve.
  const submissionsListUrl = `/courses/${courseId}/lessons/${lessonId}/submissions`;

  function withFormData(
    action: (fd: FormData) => Promise<void>,
    options?: { redirectTo?: string; successText?: string },
  ) {
    return (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      setMessage(null);
      const fd = new FormData();
      fd.set('submission_id', submissionId);
      fd.set('instructor_feedback', feedback);
      startTransition(async () => {
        try {
          await action(fd);
          setMessage({
            type: 'success',
            text: options?.successText ?? 'Saved.',
          });
          if (options?.redirectTo) {
            // Push triggers client-side navigation. `refresh` afterwards
            // ensures the destination renders against fresh data rather
            // than a stale cached version.
            router.push(options.redirectTo);
            router.refresh();
          }
        } catch (err) {
          setMessage({
            type: 'error',
            text: err instanceof Error ? err.message : 'Action failed',
          });
        }
      });
    };
  }

  function handleRedraft(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(null);
    const fd = new FormData();
    fd.set('submission_id', submissionId);
    startAiTransition(async () => {
      try {
        await redraftAiFeedback(fd);
        setMessage({ type: 'success', text: 'AI draft refreshed.' });
      } catch (err) {
        setMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'AI draft failed',
        });
      }
    });
  }

  function copyAiToFeedback() {
    if (aiFeedback) setFeedback(aiFeedback);
  }

  return (
    <div className="space-y-4">
      {/* ── AI draft card ─────────────────────────────────────────────── */}
      <div className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-medium text-slate-900 dark:text-white">
            AI draft
          </h2>
          <div className="flex gap-2">
            <form onSubmit={handleRedraft}>
              <button
                type="submit"
                disabled={aiPending}
                className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-neutral-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 disabled:opacity-50 transition-colors"
              >
                {aiPending
                  ? 'Drafting…'
                  : aiFeedback
                    ? 'Re-draft'
                    : 'Generate draft'}
              </button>
            </form>
            {aiFeedback && (
              <button
                type="button"
                onClick={copyAiToFeedback}
                className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-neutral-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 transition-colors"
              >
                Copy to feedback
              </button>
            )}
          </div>
        </div>
        {aiFeedback ? (
          <div className="whitespace-pre-wrap text-sm text-neutral-700 dark:text-slate-300 border-l-2 border-purple-300 dark:border-purple-500/50 pl-3">
            {aiFeedback}
          </div>
        ) : (
          <p className="text-sm text-neutral-500 dark:text-slate-400">
            No AI draft yet.{' '}
            {aiPending
              ? 'Drafting…'
              : 'Click Generate draft to create one with Claude.'}
          </p>
        )}
      </div>

      {/* ── Instructor feedback card ──────────────────────────────────── */}
      <div className="rounded-lg border border-neutral-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-slate-900 dark:text-white">
            Instructor feedback
          </h2>
          <StatusBadge status={status} />
        </div>

        <textarea
          rows={12}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          maxLength={20_000}
          disabled={isApproved}
          placeholder="What the student will see. Edit the AI draft or write from scratch."
          className="w-full rounded-md border border-neutral-300 px-3 py-2 text-base sm:text-sm font-mono text-slate-900 placeholder-neutral-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500 disabled:bg-neutral-50 disabled:text-neutral-500 dark:disabled:bg-slate-800/50 dark:disabled:text-slate-400 transition-colors"
        />
        <p className="text-xs text-neutral-500 dark:text-slate-400">
          The student receives this text by email when you approve.
        </p>

        {isApproved && approvedAt && (
          <p className="text-xs text-green-700 dark:text-emerald-400">
            Approved {new Date(approvedAt).toLocaleString()}
          </p>
        )}

        {message && (
          <div
            className={`text-sm ${
              message.type === 'success'
                ? 'text-green-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {message.text}
          </div>
        )}

        {!isApproved && (
          <div className="flex flex-col sm:flex-row gap-2">
            <form onSubmit={withFormData(saveDraft)} className="flex-1">
              <button
                type="submit"
                disabled={pending}
                className="w-full rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-neutral-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 disabled:opacity-50 transition-colors"
              >
                Save draft
              </button>
            </form>
            <form
              onSubmit={withFormData(requestRevision, {
                redirectTo: submissionsListUrl,
                successText: 'Revision requested. Returning to submissions…',
              })}
              className="flex-1"
            >
              <button
                type="submit"
                disabled={pending || feedback.trim().length === 0}
                className="w-full rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20 disabled:opacity-50 transition-colors"
              >
                Request revision
              </button>
            </form>
            <form
              onSubmit={withFormData(approveSubmission, {
                redirectTo: submissionsListUrl,
                successText: 'Approved. Returning to submissions…',
              })}
              className="flex-1"
            >
              <button
                type="submit"
                disabled={pending || feedback.trim().length === 0}
                className="w-full rounded-md bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 transition-colors"
              >
                Approve &amp; email
              </button>
            </form>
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
        'bg-neutral-200 text-neutral-700 dark:bg-slate-700 dark:text-slate-300'
      }`}
    >
      {label.replace('_', ' ')}
    </span>
  );
}