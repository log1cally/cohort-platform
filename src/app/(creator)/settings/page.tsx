'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

export default function CreatorSettingsPage() {
  const router = useRouter();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);

  const [orgId, setOrgId] = useState<string | null>(null);
  const [orgName, setOrgName] = useState('');
  const [orgSlug, setOrgSlug] = useState('');
  const [stripeAccount, setStripeAccount] = useState<string | null>(null);
  const [stripeOnboarded, setStripeOnboarded] = useState(false);

  // Track the auto-generated slug so we only update it from name changes
  // while the user hasn't manually edited the slug.
  const [autoSlug, setAutoSlug] = useState('');

  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    async function load() {
      try {
        const {
          data: { user },
          error: userErr,
        } = await supabase.auth.getUser();
        if (userErr || !user) {
          router.push('/login?redirectTo=/settings');
          return;
        }

        const { data: org, error: orgErr } = await supabase
          .from('organisations')
          .select('id, name, slug, stripe_account, stripe_onboarded')
          .eq('owner_user_id', user.id)
          .maybeSingle();
        if (orgErr) throw orgErr;

        // Students hitting this page get bounced to /account.
        if (!org) {
          router.push('/account');
          return;
        }

        setOrgId(org.id);
        setOrgName(org.name || '');
        setOrgSlug(org.slug || '');
        setAutoSlug(slugify(org.name || ''));
        setStripeAccount(org.stripe_account);
        setStripeOnboarded(org.stripe_onboarded);
      } catch (err) {
        setMessage({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Failed to load settings.',
        });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [router, supabase]);

  function slugify(s: string) {
    return s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
  }

  function handleOrgNameChange(value: string) {
    setOrgName(value);
    // Only auto-sync slug while it matches the previously auto-generated one
    // (i.e. the user hasn't manually customised it).
    if (orgSlug === autoSlug) {
      const next = slugify(value);
      setOrgSlug(next);
      setAutoSlug(next);
    } else {
      setAutoSlug(slugify(value));
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      setUpdating(true);
      setMessage({ type: '', text: '' });
      const { error } = await supabase
        .from('organisations')
        .update({ name: orgName, slug: orgSlug })
        .eq('id', orgId!);
      if (error) {
        // Catch slug-collision errors specifically so the message is useful.
        if (error.code === '23505') {
          throw new Error(
            'That slug is already taken. Try a different one.',
          );
        }
        throw error;
      }
      setMessage({ type: 'success', text: 'Saved.' });
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save.',
      });
    } finally {
      setUpdating(false);
    }
  }

  function handleStripeConnect() {
    router.push('/onboarding/stripe');
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500 dark:text-slate-400 font-medium animate-pulse">
        Loading…
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto mt-10 p-6 sm:p-8 bg-white dark:bg-slate-900 rounded-2xl shadow-xl shadow-slate-200/50 dark:shadow-none border border-slate-150/60 dark:border-slate-800 mb-12">
      <h1 className="text-2xl font-bold mb-1 text-slate-900 dark:text-white tracking-tight">
        Creator settings
      </h1>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
        Organisation and payouts.{' '}
        <Link
          href="/account"
          className="font-medium text-blue-600 underline decoration-blue-500/30 underline-offset-4 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
        >
          Personal profile is in Account.
        </Link>
      </p>

      {message.text && (
        <div
          className={`p-4 rounded-xl mb-6 text-sm flex items-center border ${
            message.type === 'success'
              ? 'bg-emerald-50/60 text-emerald-800 border-emerald-100 font-medium dark:bg-emerald-950/20 dark:text-emerald-400 dark:border-emerald-900/40'
              : 'bg-rose-50/60 text-rose-800 border-rose-100 dark:bg-rose-950/20 dark:text-rose-400 dark:border-rose-900/40'
          }`}
        >
          <span className="mr-2">{message.type === 'success' ? '✓' : '⚠️'}</span>
          {message.text}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-4">
            Organisation
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Name
              </label>
              <input
                type="text"
                value={orgName}
                onChange={(e) => handleOrgNameChange(e.target.value)}
                className="w-full border border-slate-300 bg-white dark:bg-slate-800 dark:border-slate-700 rounded-lg px-4 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                placeholder="Dizzy Otter"
                required
              />
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                Shown to students on your course pages.
              </p>
            </div>
            
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Public URL
              </label>
              <div className="flex rounded-lg shadow-sm overflow-hidden border border-slate-300 dark:border-slate-700 focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500 transition-all">
                <span className="inline-flex items-center px-3 border-r border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-400 dark:text-slate-500 text-xs select-none font-medium">
                  /c/
                </span>
                <input
                  type="text"
                  value={orgSlug}
                  onChange={(e) =>
                    setOrgSlug(
                      e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9-]/g, ''),
                    )
                  }
                  className="w-full bg-white dark:bg-slate-800 px-4 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
                  placeholder="dizzy-otter"
                  required
                />
              </div>
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                Lowercase letters, numbers, and hyphens. Must be unique.
              </p>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={updating}
          className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 px-4 rounded-lg text-sm shadow-sm hover:shadow active:scale-[0.99] transition-all disabled:opacity-50 duration-150 cursor-pointer"
        >
          {updating ? 'Saving…' : 'Save changes'}
        </button>
      </form>

      <hr className="my-6 border-slate-100 dark:border-slate-800" />

      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-4">
          Payouts
        </h2>
        <div className="p-5 rounded-2xl bg-slate-50/60 dark:bg-slate-950/40 border border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Stripe Connect
              </span>
              {stripeOnboarded ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/40 dark:border-emerald-900/30">
                  Active
                </span>
              ) : stripeAccount ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200/40 dark:border-amber-900/30">
                  Pending
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  Not connected
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md leading-relaxed">
              Connect Stripe to charge for cohorts. Test mode only.
            </p>
            {stripeAccount && (
              <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800/80 px-2 py-0.5 rounded inline-block mt-1">
                {stripeAccount}
              </p>
            )}
          </div>
          {stripeOnboarded ? (
            <a
              href="https://dashboard.stripe.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center w-full sm:w-auto font-semibold py-2 px-4 rounded-lg text-xs shadow-sm bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 active:scale-[0.98] transition-all no-underline duration-150 cursor-pointer"
            >
              Manage on Stripe
            </a>
          ) : (
            <button
              type="button"
              onClick={handleStripeConnect}
              className="w-full sm:w-auto font-semibold py-2 px-4 rounded-lg text-xs shadow-sm text-center bg-blue-600 text-white hover:bg-blue-500 active:scale-[0.98] transition-all duration-150 cursor-pointer"
            >
              {stripeAccount ? 'Continue onboarding' : 'Set up payments'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}