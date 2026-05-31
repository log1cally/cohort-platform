import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { submitCheckin } from '@/lib/actions/student-activity';
import { weekStartUtc, formatWeekStart } from '@/lib/activity/constants';

export const dynamic = 'force-dynamic';

export default async function CheckinPage({
  params,
  searchParams,
}: {
  params: Promise<{ cohort_id: string }>;
  searchParams: Promise<{ ok?: string }>;
}) {
  const { cohort_id } = await params;
  const { ok } = await searchParams;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?redirectTo=/learn/${cohort_id}/checkin`);

  const { data: enrolment } = await supabase
    .from('cohort_enrolments')
    .select('id')
    .eq('cohort_id', cohort_id)
    .eq('student_id', user.id)
    .maybeSingle();
  if (!enrolment) notFound();

  const { data: cohort } = await supabase
    .from('cohorts')
    .select('id, name')
    .eq('id', cohort_id)
    .maybeSingle();

  const weekStart = formatWeekStart(weekStartUtc());

  // Pre-fill from any existing entry for this week.
  const { data: existing } = await supabase
    .from('checkins')
    .select('id, what_went_well, what_struggled, next_focus')
    .eq('cohort_id', cohort_id)
    .eq('student_id', user.id)
    .eq('week_start', weekStart)
    .maybeSingle();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Weekly check-in
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {cohort?.name ?? 'Cohort'} — week of{' '}
              {new Date(weekStart).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              })}
            </p>
          </div>
          <Link
            href={`/learn/${cohort_id}`}
            className="text-sm font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 underline decoration-blue-500/30 underline-offset-4"
          >
            ← Back to cohort
          </Link>
        </div>

        {ok === '1' && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            Check-in saved. Thanks!
          </div>
        )}

        <form action={submitCheckin} className="space-y-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-5 sm:p-6">
          <input type="hidden" name="cohort_id" value={cohort_id} />

          <Field
            id="what_went_well"
            label="What went well this week?"
            placeholder="A win, a breakthrough, something that clicked..."
            defaultValue={existing?.what_went_well ?? ''}
          />

          <Field
            id="what_struggled"
            label="What did you struggle with?"
            placeholder="Where you got stuck or what felt confusing..."
            defaultValue={existing?.what_struggled ?? ''}
          />

          <Field
            id="next_focus"
            label="What will you focus on next week?"
            placeholder="A specific goal or area to tackle..."
            defaultValue={existing?.next_focus ?? ''}
          />

          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <button
              type="submit"
              className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 active:scale-[0.98] transition-all"
            >
              {existing ? 'Update check-in' : 'Submit check-in'}
            </button>
            <Link
              href={`/learn/${cohort_id}`}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 text-center transition-all"
            >
              Cancel
            </Link>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Only you and your instructor can see these answers. First
            submission this week earns 15 points on the leaderboard.
          </p>
        </form>
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  placeholder,
  defaultValue,
}: {
  id: string;
  label: string;
  placeholder: string;
  defaultValue: string;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
      >
        {label}
      </label>
      <textarea
        id={id}
        name={id}
        rows={4}
        maxLength={2000}
        defaultValue={defaultValue}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white transition-all"
      />
    </div>
  );
}
