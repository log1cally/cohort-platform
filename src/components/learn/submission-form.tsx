'use client';

import { useState, useTransition } from 'react';
import { submitAssignment } from '@/lib/actions/submissions';

type UploadedFile = { name: string; path: string; size: number };

type Props = {
  lessonId: string;
  cohortId: string;
  allowFiles: boolean;
  initialContent: string;
  initialFiles: UploadedFile[];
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
  const [files, setFiles] = useState<UploadedFile[]>(initialFiles);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    setUploading(true);
    setError(null);

    try {
      const uploaded: UploadedFile[] = [];
      for (const file of Array.from(list)) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('lesson_id', lessonId);
        const res = await fetch('/api/upload/submission', {
          method: 'POST',
          body: fd,
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? 'Upload failed');
        uploaded.push(json);
      }
      setFiles((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  function removeFile(path: string) {
    setFiles((prev) => prev.filter((f) => f.path !== path));
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.set('lesson_id', lessonId);
    fd.set('cohort_id', cohortId);
    fd.set('content_md', content);
    fd.set('files_json', JSON.stringify(files));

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
        <label
          htmlFor="content_md"
          className="block text-sm font-medium mb-1"
        >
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
          <label className="block text-sm font-medium mb-1">Attachments</label>
          <input
            type="file"
            multiple
            disabled={uploading}
            onChange={handleFileSelect}
            className="block text-sm"
          />
          {uploading && (
            <p className="mt-1 text-xs text-neutral-500">Uploading…</p>
          )}
          {files.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {files.map((f) => (
                <li
                  key={f.path}
                  className="flex items-center justify-between gap-3 rounded-md bg-neutral-50 px-3 py-2"
                >
                  <span className="truncate">
                    {f.name}{' '}
                    <span className="text-xs text-neutral-500">
                      ({Math.round(f.size / 1024)} KB)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeFile(f.path)}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={pending || uploading}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
        >
          {pending
            ? 'Saving…'
            : alreadySubmitted
              ? 'Update submission'
              : 'Submit'}
        </button>
        {savedAt && (
          <span className="text-xs text-green-700">Saved at {savedAt}</span>
        )}
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>
    </form>
  );
}
