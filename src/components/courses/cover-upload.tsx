'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

export function CoverImageUpload({
  courseId,
  initialUrl,
  onUploaded,
}: {
  courseId: string;
  initialUrl: string | null;
  onUploaded: (url: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      if (!res.ok) throw new Error(json.error || 'Upload failed');
      setUrl(json.publicUrl);
      onUploaded(json.publicUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="aspect-[16/9] w-full rounded-lg border border-dashed border-neutral-300 bg-neutral-50 flex items-center justify-center overflow-hidden relative">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt="Course cover"
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="text-sm text-neutral-500">No cover image yet</span>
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
            onClick={() => {
              setUrl(null);
              onUploaded('');
            }}
          >
            Remove
          </Button>
        )}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
