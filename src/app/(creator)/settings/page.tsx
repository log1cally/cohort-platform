'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { openStripeDashboard } from '@/lib/actions/org';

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
    // Delegates to the M3 onboarding page (which calls
    // startStripeOnboarding → accounts.create / accountLinks.create).
    router.push('/onboarding/stripe');
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-neutral-500">Loading…</div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto mt-10 p-6 bg-white rounded-lg shadow-md border border-neutral-100 mb-12">
      <h1 className="text-2xl font-bold mb-1 text-neutral-900">
        Creator settings
      </h1>
      <p className="text-sm text-neutral-500 mb-6">
        Organisation and payouts.{' '}
        <Link
          href="/account"
          className="underline hover:text-neutral-900"
        >
          Personal profile is in Account.
        </Link>
      </p>

      {message.text && (
        <div
          className={`p-3 rounded-md mb-6 text-sm ${
            message.type === 'success'
              ? 'bg-green-50 text-green-700 font-medium'
              : 'bg-red-50 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-400 mb-3">
            Organisation
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">
                Name
              </label>
              <input
                type="text"
                value={orgName}
                onChange={(e) => handleOrgNameChange(e.target.value)}
                className="w-full border border-neutral-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900"
                placeholder="Dizzy Otter"
                required
              />
              <p className="mt-1 text-xs text-neutral-500">
                Shown to students on your course pages.
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">
                Public URL
              </label>
              <div className="flex rounded-md shadow-sm">
                <span className="inline-flex items-center px-3 rounded-l-md border border-r-0 border-neutral-300 bg-neutral-50 text-neutral-500 text-xs">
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
                  className="w-full border border-neutral-300 rounded-r-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900"
                  placeholder="dizzy-otter"
                  required
                />
              </div>
              <p className="mt-1 text-xs text-neutral-500">
                Lowercase letters, numbers, and hyphens. Must be unique.
              </p>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={updating}
          className="w-full bg-neutral-900 hover:bg-neutral-800 text-white font-medium py-2 px-4 rounded-md text-sm shadow-sm transition-colors disabled:opacity-50"
        >
          {updating ? 'Saving…' : 'Save'}
        </button>
      </form>

      <hr className="my-6 border-neutral-200" />

      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-400 mb-3">
          Payouts
        </h2>
        <div className="p-4 rounded-lg bg-neutral-50 border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm font-semibold text-neutral-900">
                Stripe Connect
              </span>
              {stripeOnboarded ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                  Active
                </span>
              ) : stripeAccount ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-yellow-100 text-yellow-800">
                  Pending
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-neutral-200 text-neutral-700">
                  Not connected
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-500 max-w-md">
              Connect Stripe to charge for cohorts. Test mode only.
            </p>
            {stripeAccount && (
              <p className="text-xs font-mono text-neutral-400 mt-1.5">
                {stripeAccount}
              </p>
            )}
          </div>
          {stripeOnboarded ? (
          <form action={openStripeDashboard}>
            <button
              type="submit"
              className="w-full sm:w-auto font-medium py-2 px-4 rounded-md text-sm shadow-sm transition-all text-center bg-neutral-900 text-white hover:bg-neutral-800"
            >
              Manage on Stripe
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={handleStripeConnect}
            className="w-full sm:w-auto font-medium py-2 px-4 rounded-md text-sm shadow-sm transition-all text-center bg-neutral-900 text-white hover:bg-neutral-800"
          >
            {stripeAccount ? 'Continue onboarding' : 'Set up payments'}
          </button>
        )}
        </div>
      </div>
    </div>
  );
}
