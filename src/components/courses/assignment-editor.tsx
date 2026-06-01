'use client';

import { useState, useTransition } from 'react';
import { deleteAssignment, upsertAssignment } from '@/lib/actions/lessons';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/input';

interface Assignment {
  id: string;
  prompt: string;
  rubric: string | null;
  allow_files: boolean;
}

export function AssignmentEditor({
  lessonId,
  courseId,
  assignment,
}: {
  lessonId: string;
  courseId: string;
  assignment: Assignment | null;
}) {
  const [editing, setEditing] = useState(Boolean(assignment));
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null,
  );

  if (!editing) {
    return (
      <div className="text-sm text-neutral-600">
        <p className="mb-3">
          No assignment attached to this lesson yet. Add one so students have
          something to submit.
        </p>
        <Button onClick={() => setEditing(true)} variant="secondary">
          Add assignment
        </Button>
      </div>
    );
  }

  function onSubmit(fd: FormData) {
    setMsg(null);
    startTransition(async () => {
      const res = await upsertAssignment(fd);
      if ('error' in res && res.error) {
        setMsg({ kind: 'err', text: res.error });
      } else {
        setMsg({ kind: 'ok', text: 'Assignment saved.' });
      }
    });
  }

  function onDelete() {
    if (!confirm('Delete the assignment for this lesson?')) return;
    const fd = new FormData();
    fd.set('lesson_id', lessonId);
    fd.set('course_id', courseId);
    startTransition(async () => {
      const res = await deleteAssignment(fd);
      if ('error' in res && res.error) {
        setMsg({ kind: 'err', text: res.error });
      } else {
        setEditing(false);
        setMsg(null);
      }
    });
  }

  return (
    <form action={onSubmit} className="space-y-4">
      <input type="hidden" name="lesson_id" value={lessonId} />
      <input type="hidden" name="course_id" value={courseId} />

      <Field
        label="Prompt"
        htmlFor="prompt"
        hint="What should the student produce or answer? Markdown supported."
      >
        <Textarea
          id="prompt"
          name="prompt"
          rows={8}
          required
          maxLength={20_000}
          defaultValue={assignment?.prompt ?? ''}
          className="font-mono text-[13px]"
        />
      </Field>

      <Field
        label="Rubric (optional)"
        htmlFor="rubric"
        hint="Markdown used to guide AI feedback."
      >
        <Textarea
          id="rubric"
          name="rubric"
          rows={6}
          maxLength={20_000}
          defaultValue={assignment?.rubric ?? ''}
          className="font-mono text-[13px]"
        />
      </Field>

      <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
        <input
          type="checkbox"
          name="allow_files"
          defaultChecked={assignment?.allow_files ?? true}
          className="rounded border-neutral-300 dark:border-slate-700"
        />
        <span>Allow file uploads with the submission</span>
      </label>

      <div className="flex items-center justify-between gap-3">
        {assignment ? (
          <Button
            type="button"
            variant="ghost"
            onClick={onDelete}
            disabled={isPending}
          >
            Remove assignment
          </Button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-3">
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
            {isPending ? 'Saving…' : 'Save assignment'}
          </Button>
        </div>
      </div>
    </form>
  );
}
