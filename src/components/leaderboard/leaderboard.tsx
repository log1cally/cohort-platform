'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { LeaderboardEntry } from '@/types/leaderboard';

type Props = {
  cohortId: string;
  currentUserId: string;
  initialEntries: LeaderboardEntry[];
};

type RealtimeEvent = {
  id: string;
  student_id: string;
  cohort_id: string;
  event_type: string;
  points: number;
  created_at: string;
};

export function Leaderboard({
  cohortId,
  currentUserId,
  initialEntries,
}: Props) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>(initialEntries);
  const [seenEventIds] = useState<Set<string>>(
    () => new Set<string>(),
  );
  // Tracks whether the Realtime channel is connected. Visible to the user
  // so they know live updates are working.
  const [live, setLive] = useState(false);

  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel(`leaderboard:${cohortId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'activity_events',
          filter: `cohort_id=eq.${cohortId}`,
        },
        (payload) => {
          const event = payload.new as RealtimeEvent;
          if (seenEventIds.has(event.id)) return;
          seenEventIds.add(event.id);
          applyDelta(setEntries, event);
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setLive(true);
        else if (status === 'CHANNEL_ERROR' || status === 'CLOSED') setLive(false);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [cohortId, seenEventIds]);

  if (entries.length === 0) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-8 text-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          No activity yet. Complete a lesson or submit an assignment to get
          on the board.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span
          className={`inline-block h-2 w-2 rounded-full ${
            live ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
          }`}
          aria-hidden
        />
        {live ? 'Live' : 'Connecting…'}
      </div>

      <ol className="space-y-2">
        {entries.map((e, i) => {
          const isMe = e.student_id === currentUserId;
          const rank = i + 1;
          return (
            <li
              key={e.student_id}
              className={`flex items-center gap-3 sm:gap-4 rounded-xl border px-3 py-3 sm:px-4 sm:py-3 transition-colors ${
                isMe
                  ? 'border-blue-200 bg-blue-50 dark:border-blue-500/30 dark:bg-blue-500/10'
                  : 'border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div
                className={`flex-shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-bold ${
                  rank === 1
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                    : rank === 2
                      ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                      : rank === 3
                        ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
                aria-label={`Rank ${rank}`}
              >
                {rank}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold truncate text-slate-900 dark:text-white">
                  {e.display_name}
                  {isMe && (
                    <span className="ml-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                      you
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {e.events} action{e.events === 1 ? '' : 's'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                  {e.points}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  points
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Merge an incoming Realtime event into the leaderboard entries. The new
 * event might be from a student already on the board (bump their total)
 * or a new student (insert and sort).
 *
 * Note: we don't have the student's display_name in the Realtime payload.
 * For new students we fall back to a "Student" label until the next page
 * refresh. (Future polish: a server endpoint to resolve names client-side.)
 */
function applyDelta(
  setEntries: React.Dispatch<React.SetStateAction<LeaderboardEntry[]>>,
  event: RealtimeEvent,
) {
  setEntries((prev) => {
    const idx = prev.findIndex((e) => e.student_id === event.student_id);
    let next: LeaderboardEntry[];
    if (idx === -1) {
      next = [
        ...prev,
        {
          student_id: event.student_id,
          display_name: 'Student',
          points: event.points,
          events: 1,
        },
      ];
    } else {
      next = prev.map((e, i) =>
        i === idx
          ? { ...e, points: e.points + event.points, events: e.events + 1 }
          : e,
      );
    }
    next.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      return b.events - a.events;
    });
    return next;
  });
}
