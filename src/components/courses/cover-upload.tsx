'use client';

import { useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { setCourseCoverImage } from '@/lib/actions/courses';

export function CoverImageUpload({
  courseId,
  initialUrl,
  onUploaded,
}: {
  courseId: string;
  initialUrl: string | null;
  onUploaded?: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startSaving] = useTransition();

  async function handleFile(file: File) {
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('course_id', courseId);

      const res = await fetch('/api/upload/cover', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Upload failed');
      }
      // The upload route may return `publicUrl` or `url` depending on its
      // current shape — accept either. If neither is present, the bucket
      // is likely private and the route is returning a path that we'd need
      // to sign for display.
      const newUrl: string | undefined = json.publicUrl ?? json.url;
      if (!newUrl) {
        throw new Error(
          'Upload succeeded but no public URL returned. Check that the course-covers bucket is set to public.',
        );
      }

      // Bust browser cache by appending a timestamp. Without this, replacing
      // the cover with a new image at the same storage path leaves the old
      // image in the <img> render until next hard reload.
      const cacheBusted = `${newUrl}${newUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;

      // Persist to DB. Wrapped in startTransition so React doesn't block the
      // UI on the round-trip — the cover image updates immediately on screen
      // and the DB write happens in the background.
      startSaving(async () => {
        try {
          await setCourseCoverImage(courseId, newUrl);
        } catch (err) {
          // The image is in storage but DB didn't get updated. Surface this
          // so the user knows to retry — the next form save will pick it up
          // from local state if they keep going.
          setError(
            err instanceof Error
              ? `Image uploaded but failed to save reference: ${err.message}`
              : 'Image uploaded but failed to save reference.',
          );
        }
      });

      // Update local preview state.
      setUrl(cacheBusted);

      // Notify parent if it cares (e.g., to update form state).
      onUploaded?.(newUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function handleRemove() {
    setError(null);
    startSaving(async () => {
      try {
        await setCourseCoverImage(courseId, null);
        setUrl(null);
        onUploaded?.('');
      } catch (err) {
        setError(
          err instanceof Error
            ? `Failed to remove cover: ${err.message}`
            : 'Failed to remove cover.',
        );
      }
    });
  }

  return (
    <div className="space-y-2">
      <div className="aspect-[16/9] w-full rounded-lg border border-dashed border-neutral-300 dark:border-slate-700 bg-neutral-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden relative">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt="Course cover"
            className="w-full h-full object-cover"
            onError={() => {
              setError(
                'Image cannot be displayed. The storage bucket may be private — set course-covers to public, or switch to signed URLs.',
              );
            }}
          />
        ) : (
          <span className="text-sm text-neutral-500 dark:text-slate-400">
            No cover image yet
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? 'Uploading…' : url ? 'Replace image' : 'Upload image'}
        </Button>
        {url && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleRemove}
          >
            Remove
          </Button>
        )}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}