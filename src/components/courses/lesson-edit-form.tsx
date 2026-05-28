'use client';

import { useState, useTransition } from 'react';
import { updateLesson } from '@/lib/actions/lessons';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';

export function LessonEditForm({
  lesson,
}: {
  lesson: {
    id: string;
    course_id: string;
    title: string;
    content_md: string | null;
    video_url: string | null;
    drip_day: number;
  };
}) {
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null,
  );

  function onSubmit(fd: FormData) {
    setMsg(null);
    startTransition(async () => {
      const res = await updateLesson(fd);
      if ('error' in res && res.error) {
        setMsg({ kind: 'err', text: res.error });
      } else {
        setMsg({ kind: 'ok', text: 'Saved.' });
      }
    });
  }

  return (
    <form action={onSubmit} className="space-y-4">
      <input type="hidden" name="id" value={lesson.id} />
      <input type="hidden" name="course_id" value={lesson.course_id} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:col-span-2">
          <Field label="Lesson title" htmlFor="title">
            <Input
              id="title"
              name="title"
              required
              maxLength={200}
              defaultValue={lesson.title}
            />
          </Field>
        </div>
        <Field
          label="Drip day"
          htmlFor="drip_day"
          hint="Days after the cohort start when this lesson unlocks."
        >
          <Input
            id="drip_day"
            name="drip_day"
            type="number"
            min={0}
            max={365}
            required
            defaultValue={lesson.drip_day}
          />
        </Field>
      </div>

      <Field
        label="Video URL (optional)"
        htmlFor="video_url"
        hint="Vimeo, YouTube, Loom — any embed."
      >
        <Input
          id="video_url"
          name="video_url"
          type="url"
          defaultValue={lesson.video_url ?? ''}
          placeholder="https://"
        />
      </Field>

      <Field
        label="Content (markdown)"
        htmlFor="content_md"
        hint="Standard markdown — headings, lists, code fences, links."
      >
        <Textarea
          id="content_md"
          name="content_md"
          rows={18}
          maxLength={50_000}
          defaultValue={lesson.content_md ?? ''}
          className="font-mono text-[13px]"
        />
      </Field>

      <div className="flex items-center justify-end gap-3">
        {msg && (
          <span
            className={
              msg.kind === 'ok'
                ? 'text-sm text-green-600'
                : 'text-sm text-red-600'
            }
          >
            {msg.text}
          </span>
        )}
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Saving…' : 'Save lesson'}
        </Button>
      </div>
    </form>
  );
}
