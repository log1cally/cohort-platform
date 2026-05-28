'use client';

import { useState, useTransition } from 'react';
import { updateCourse } from '@/lib/actions/courses';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { CoverImageUpload } from './cover-upload';

interface Course {
  id: string;
  title: string;
  description: string | null;
  cover_image_url: string | null;
  is_published: boolean;
}

export function CourseEditForm({ course }: { course: Course }) {
  const [coverUrl, setCoverUrl] = useState(course.cover_image_url ?? '');
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  function onSubmit(formData: FormData) {
    setMessage(null);
    formData.set('cover_image_url', coverUrl);
    startTransition(async () => {
      const res = await updateCourse(formData);
      if ('error' in res && res.error) {
        setMessage({ kind: 'err', text: res.error });
      } else {
        setMessage({ kind: 'ok', text: 'Saved.' });
      }
    });
  }

  return (
    <form action={onSubmit} className="space-y-5">
      <input type="hidden" name="id" value={course.id} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-4">
          <Field label="Title" htmlFor="title">
            <Input
              id="title"
              name="title"
              required
              maxLength={120}
              defaultValue={course.title}
            />
          </Field>
          <Field label="Description" htmlFor="description">
            <Textarea
              id="description"
              name="description"
              rows={6}
              maxLength={2000}
              defaultValue={course.description ?? ''}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_published"
              defaultChecked={course.is_published}
              className="rounded border-neutral-300"
            />
            <span>Published — visible on your public course page</span>
          </label>
        </div>

        <div>
          <p className="text-sm font-medium text-neutral-700 mb-1">
            Cover image
          </p>
          <CoverImageUpload
            courseId={course.id}
            initialUrl={course.cover_image_url}
            onUploaded={(url) => setCoverUrl(url)}
          />
          <input type="hidden" name="cover_image_url" value={coverUrl} />
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 pt-2">
        {message && (
          <span
            className={
              message.kind === 'ok'
                ? 'text-sm text-green-600'
                : 'text-sm text-red-600'
            }
          >
            {message.text}
          </span>
        )}
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}
