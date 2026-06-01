'use client';

import { useState, useTransition } from 'react';
import { submitAssignment } from '@/lib/actions/submissions';

type Props = {
  lessonId: string;
  cohortId: string;
  allowFiles: boolean;
  initialContent: string;
  initialFiles: string | null;
  alreadySubmitted: boolean;
};

export function SubmissionForm({
  lessonId,
  cohortId,
  allowFiles,
  initialContent,
  initialFiles,
  alreadySubmitted,
}: Props) {
  const [content, setContent] = useState(initialContent);
  const [files, setFiles] = useState<string | null>(initialFiles);
  const [fileName, setFileName] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    const file = list[0];
    setUploading(true);
    setError(null);

    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('lesson_id', lessonId);
      fd.append('cohort_id', cohortId);

      const res = await fetch('/api/upload/submission', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Upload failed');
      setFiles(json.signedUrl);
      setFileName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  function removeFile() {
    setFiles(null);
    setFileName(null);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.set('lesson_id', lessonId);
    fd.set('cohort_id', cohortId);
    fd.set('content_md', content);
    if (files) fd.set('files', files);

    startTransition(async () => {
      try {
        await submitAssignment(fd);
        setSavedAt(new Date().toLocaleTimeString());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Submit failed');
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label htmlFor="content_md" className="block text-sm font-medium mb-1">
          Your response
        </label>
        <textarea
          id="content_md"
          name="content_md"
          required
          minLength={1}
          maxLength={20_000}
          rows={10}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm font-mono"
          placeholder="Markdown supported."
        />
        <p className="mt-1 text-xs text-neutral-500">
          Markdown supported. Up to 20,000 characters.
        </p>
      </div>

      {allowFiles && (
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
            Attachment
          </label>
          {files ? (
            <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 dark:border-slate-700 bg-neutral-50 dark:bg-slate-800/50 px-3 py-2 text-sm">
              <a
                href={files}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 underline decoration-blue-500/30 underline-offset-4 truncate flex-1"
              >
                {fileName ?? 'View attachment'}
              </a>
              <button
                type="button"
                onClick={removeFile}
                className="text-xs text-red-600 hover:text-red-500 dark:text-red-400 dark:hover:text-red-300 hover:underline flex-shrink-0"
              >
                Remove
              </button>
            </div>
          ) : (
            <input
              type="file"
              disabled={uploading}
              onChange={handleFileSelect}
              className="block w-full text-sm text-slate-700 dark:text-slate-300 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-blue-50 file:text-blue-700 file:hover:bg-blue-100 dark:file:bg-blue-500/15 dark:file:text-blue-300 dark:file:hover:bg-blue-500/25 file:cursor-pointer cursor-pointer disabled:opacity-50"
            />
          )}
          {uploading && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Uploading…
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            One file, up to 10MB.
          </p>
        </div>
      )}

      <div className="flex items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={pending || uploading}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
        >
          {pending ? 'Saving…' : alreadySubmitted ? 'Update submission' : 'Submit'}
        </button>
        {savedAt && (
          <span className="text-xs text-green-700">Saved at {savedAt}</span>
        )}
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>
    </form>
  );
}