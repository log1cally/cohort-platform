'use client';

import { useState, useEffect, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

export default function AccountPage() {
  const router = useRouter();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [isCreator, setIsCreator] = useState(false);

  // Profile fields — the only thing this page edits.
  const [fullName, setFullName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');

  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    async function load() {
      try {
        const {
          data: { user },
          error: userErr,
        } = await supabase.auth.getUser();
        if (userErr || !user) {
          router.push('/login?redirectTo=/account');
          return;
        }
        setUserId(user.id);

        // Profile (always) + a tiny org existence check (to know whether
        // to show the "Creator settings" link).
        const [profileRes, orgRes] = await Promise.all([
          supabase
            .from('profiles')
            .select('full_name, avatar_url')
            .eq('id', user.id)
            .single(),
          supabase
            .from('organisations')
            .select('id')
            .eq('owner_user_id', user.id)
            .maybeSingle(),
        ]);

        if (profileRes.error && profileRes.error.code !== 'PGRST116') {
          throw profileRes.error;
        }
        if (profileRes.data) {
          setFullName(profileRes.data.full_name || '');
          setAvatarUrl(profileRes.data.avatar_url || '');
        }
        if (orgRes.data) setIsCreator(true);
      } catch (err) {
        setMessage({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Failed to load account data.',
        });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [router, supabase]);

  async function handleAvatarUpload(e: ChangeEvent<HTMLInputElement>) {
    try {
      setUploading(true);
      setMessage({ type: '', text: '' });
      if (!e.target.files || e.target.files.length === 0) return;

      const fd = new FormData();
      fd.append('file', e.target.files[0]);

      const res = await fetch('/api/upload/avatar', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload failed');

      setAvatarUrl(json.publicUrl);
      setMessage({
        type: 'success',
        text: 'Avatar uploaded — click Save to keep it.',
      });
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Avatar upload failed.',
      });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      setUpdating(true);
      setMessage({ type: '', text: '' });
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: fullName, avatar_url: avatarUrl })
        .eq('id', userId!);
      if (error) throw error;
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

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.refresh();
    router.push('/login');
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
        Account
      </h1>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
        Your personal profile.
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

      {/* Avatar */}
      <div className="flex flex-col sm:flex-row items-center gap-6 pb-6 mb-6 border-b border-slate-100 dark:border-slate-800">
        <div className="relative w-24 h-24 group">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt="Avatar"
              className="w-24 h-24 rounded-full object-cover border border-slate-200 dark:border-slate-700 shadow-inner"
            />
          ) : (
            <div className="w-24 h-24 rounded-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-500 font-bold text-2xl select-none">
              {(fullName || '?').charAt(0).toUpperCase()}
            </div>
          )}
          {uploading && (
            <div className="absolute inset-0 bg-slate-950/60 rounded-full flex items-center justify-center text-[11px] font-semibold text-white backdrop-blur-[1px]">
              Uploading…
            </div>
          )}
        </div>
        <div className="text-center sm:text-left space-y-1.5">
          <label className="cursor-pointer inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all duration-150">
            {uploading ? 'Uploading…' : 'Change avatar'}
            <input
              type="file"
              className="hidden"
              accept="image/*"
              onChange={handleAvatarUpload}
              disabled={uploading}
            />
          </label>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            PNG, JPEG, WebP or GIF up to 5MB.
          </p>
        </div>
      </div>

      {/* Profile form */}
      <form onSubmit={handleSave} className="space-y-6">
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Full name
          </label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full border border-slate-300 bg-white dark:bg-slate-800 dark:border-slate-700 rounded-lg px-4 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            placeholder="Jane Doe"
            required
          />
        </div>

        <button
          type="submit"
          disabled={updating}
          className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 px-4 rounded-lg text-sm shadow-sm hover:shadow active:scale-[0.99] transition-all disabled:opacity-50 duration-150 cursor-pointer"
        >
          {updating ? 'Saving…' : 'Save changes'}
        </button>
      </form>

      {/* Pointer to creator settings — only for creators */}
      {isCreator && (
        <>
          <hr className="my-6 border-slate-100 dark:border-slate-800" />
          <Link
            href="/settings"
            className="block p-5 rounded-2xl bg-slate-50/40 dark:bg-slate-950/20 border border-slate-150 dark:border-slate-800/60 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-sm transition-all group"
          >
            <div className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
              Creator settings →
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Manage your organisation, public URL, and Stripe payouts.
            </div>
          </Link>
        </>
      )}

      <hr className="my-6 border-slate-100 dark:border-slate-800" />

      <div className="flex flex-col sm:flex-row sm:justify-between items-center gap-3">
        <button
          type="button"
          onClick={() => router.push('/reset')}
          className="w-full sm:w-auto inline-flex h-[38px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all duration-150 cursor-pointer"
        >
          Change password
        </button>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full sm:w-auto inline-flex h-[38px] items-center justify-center rounded-lg bg-rose-50 hover:bg-rose-100/80 text-rose-600 dark:bg-rose-950/20 dark:text-rose-400 dark:hover:bg-rose-950/40 border border-rose-100 dark:border-rose-900/30 text-sm font-semibold active:scale-[0.98] transition-all duration-150 cursor-pointer"
        >
          Log out
        </button>
      </div>
    </div>
  );
}