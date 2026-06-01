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
      <div className="px-5 py-10 text-center text-sm text-neutral-500 dark:text-slate-400">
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
        <div className="px-5 py-2 text-sm text-red-600 dark:text-red-400 border-b border-neutral-200 dark:border-slate-800">
          {error}
        </div>
      )}
      <ul className="divide-y divide-neutral-200 dark:divide-slate-800">
        {lessons.map((l, idx) => (
          <li
            key={l.id}
            draggable
            onDragStart={() => onDragStart(l.id)}
            onDragOver={(e) => onDragOver(e, l.id)}
            onDragEnd={onDragEnd}
            className={cn(
              'px-5 py-3 flex items-center gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors',
              draggingId === l.id && 'opacity-50',
              isPending && 'pointer-events-none',
            )}
          >
            {/* Drag handle — fixed width */}
            <span
              className="flex-shrink-0 cursor-grab select-none text-neutral-400 dark:text-slate-500 active:cursor-grabbing w-4 text-center"
              aria-label="Drag to reorder"
              title="Drag to reorder"
            >
              ⋮⋮
            </span>

            {/* Row number — fixed width so they line up */}
            <span className="flex-shrink-0 text-xs text-neutral-400 dark:text-slate-500 w-6 tabular-nums text-right">
              {String(idx + 1).padStart(2, '0')}
            </span>

            {/* Title + assignment badge — takes remaining space, truncates */}
            <div className="flex-1 min-w-0 flex items-center gap-2">
              <Link
                href={`/courses/${courseId}/lessons/${l.id}`}
                className="font-medium text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 hover:underline truncate"
              >
                {l.title}
              </Link>
              {l.has_assignment && (
                <span className="flex-shrink-0 text-xs font-medium text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-500/15 px-1.5 py-0.5 rounded">
                  Assignment
                </span>
              )}
            </div>

            {/* Drip day — fixed-width column on the right, aligned across rows */}
            <div className="flex-shrink-0 text-right w-20">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Drip
              </div>
              <div className="text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                Day {l.drip_day}
              </div>
            </div>

            {/* Edit button — far right */}
            <Link
              href={`/courses/${courseId}/lessons/${l.id}`}
              className="flex-shrink-0"
            >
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