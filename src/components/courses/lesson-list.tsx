'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { reorderLessons } from '@/lib/actions/lessons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface Lesson {
  id: string;
  title: string;
  drip_day: number;
  order_index: number;
  has_assignment: boolean;
}

export function LessonList({
  courseId,
  initial,
}: {
  courseId: string;
  initial: Lesson[];
}) {
  const [lessons, setLessons] = useState<Lesson[]>(initial);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (lessons.length === 0) {
    return (
      <div className="px-5 py-10 text-center text-sm text-neutral-500">
        No lessons yet. Add one using the form above.
      </div>
    );
  }

  function persistOrder(next: Lesson[]) {
    setError(null);
    startTransition(async () => {
      const res = await reorderLessons({
        course_id: courseId,
        ordered_ids: next.map((l) => l.id),
      });
      if ('error' in res && res.error) {
        setError(res.error);
        setLessons(initial);
      }
    });
  }

  function onDragStart(id: string) {
    setDraggingId(id);
  }
  function onDragOver(e: React.DragEvent, overId: string) {
    e.preventDefault();
    if (!draggingId || draggingId === overId) return;
    setLessons((prev) => {
      const next = [...prev];
      const fromIdx = next.findIndex((l) => l.id === draggingId);
      const toIdx = next.findIndex((l) => l.id === overId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }
  function onDragEnd() {
    setDraggingId(null);
    persistOrder(lessons);
  }

  return (
    <div>
      {error && (
        <div className="px-5 py-2 text-sm text-red-600 border-b border-neutral-200">
          {error}
        </div>
      )}
      <ul className="divide-y divide-neutral-200">
        {lessons.map((l, idx) => (
          <li
            key={l.id}
            draggable
            onDragStart={() => onDragStart(l.id)}
            onDragOver={(e) => onDragOver(e, l.id)}
            onDragEnd={onDragEnd}
            className={cn(
              'px-5 py-3 flex items-center justify-between gap-3 bg-white',
              draggingId === l.id && 'opacity-50',
              isPending && 'pointer-events-none',
            )}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="cursor-grab select-none text-neutral-400 active:cursor-grabbing"
                aria-label="Drag to reorder"
                title="Drag to reorder"
              >
                ⋮⋮
              </span>
              <span className="text-xs text-neutral-400 w-6 tabular-nums">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <Link
                href={`/courses/${courseId}/lessons/${l.id}`}
                className="font-medium hover:underline truncate"
              >
                {l.title}
              </Link>
              <span className="text-xs text-neutral-500">
                day {l.drip_day}
              </span>
              {l.has_assignment && (
                <span className="text-xs text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                  Assignment
                </span>
              )}
            </div>
            <Link href={`/courses/${courseId}/lessons/${l.id}`}>
              <Button size="sm" variant="secondary">
                Edit
              </Button>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
