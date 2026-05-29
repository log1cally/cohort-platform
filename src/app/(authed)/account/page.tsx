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
        // to show the "Creator settings" link). The org row's data isn't
        // displayed here — that's /settings' job.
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
      <div className="p-8 text-center text-neutral-500">Loading…</div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto mt-10 p-6 bg-white rounded-lg shadow-md border border-neutral-100 mb-12">
      <h1 className="text-2xl font-bold mb-1 text-neutral-900">Account</h1>
      <p className="text-sm text-neutral-500 mb-6">
        Your personal profile.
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

      {/* Avatar */}
      <div className="flex flex-col sm:flex-row items-center gap-6 pb-6 mb-6 border-b border-neutral-100">
        <div className="relative w-24 h-24">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt="Avatar"
              className="w-24 h-24 rounded-full object-cover border border-neutral-200"
            />
          ) : (
            <div className="w-24 h-24 rounded-full bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-400 font-semibold text-2xl">
              {(fullName || '?').charAt(0).toUpperCase()}
            </div>
          )}
          {uploading && (
            <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center text-xs text-white">
              Uploading…
            </div>
          )}
        </div>
        <div className="text-center sm:text-left">
          <label className="cursor-pointer inline-block bg-white border border-neutral-300 hover:bg-neutral-50 text-neutral-700 text-sm font-medium py-1.5 px-4 rounded-md shadow-sm transition-colors mb-1">
            {uploading ? 'Uploading…' : 'Change avatar'}
            <input
              type="file"
              className="hidden"
              accept="image/*"
              onChange={handleAvatarUpload}
              disabled={uploading}
            />
          </label>
          <p className="text-xs text-neutral-400">
            PNG, JPEG, WebP or GIF up to 5MB.
          </p>
        </div>
      </div>

      {/* Profile form */}
      <form onSubmit={handleSave} className="space-y-6">
        <div>
          <label className="block text-sm font-medium text-neutral-700 mb-1">
            Full name
          </label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full border border-neutral-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900"
            placeholder="Jane Doe"
            required
          />
        </div>

        <button
          type="submit"
          disabled={updating}
          className="w-full bg-neutral-900 hover:bg-neutral-800 text-white font-medium py-2 px-4 rounded-md text-sm shadow-sm transition-colors disabled:opacity-50"
        >
          {updating ? 'Saving…' : 'Save'}
        </button>
      </form>

      {/* Pointer to creator settings — only for creators */}
      {isCreator && (
        <>
          <hr className="my-6 border-neutral-200" />
          <Link
            href="/settings"
            className="block p-4 rounded-lg border border-neutral-200 hover:bg-neutral-50 transition"
          >
            <div className="font-medium text-neutral-900">
              Creator settings →
            </div>
            <div className="text-xs text-neutral-500 mt-1">
              Manage your organisation, public URL, and Stripe payouts.
            </div>
          </Link>
        </>
      )}

      <hr className="my-6 border-neutral-200" />

      <div className="flex flex-col sm:flex-row sm:justify-between items-center gap-4">
        <button
          onClick={() => router.push('/reset')}
          className="w-full sm:w-auto bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-medium py-2 px-4 rounded-md text-sm transition-colors"
        >
          Change password
        </button>
        <button
          onClick={handleSignOut}
          className="w-full sm:w-auto bg-red-50 hover:bg-red-100 text-red-600 font-medium py-2 px-4 rounded-md text-sm transition-colors"
        >
          Log out
        </button>
      </div>
    </div>
  );
}
