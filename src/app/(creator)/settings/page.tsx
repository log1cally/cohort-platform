'use client';

import { useState, useEffect, ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

const MAX_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export default function CreatorSettingsPage() {
  const router = useRouter();
  const supabase = createClient();
  
  // Loading states
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [uploading, setUploading] = useState(false);
  
  // Auth state
  const [userId, setUserId] = useState<string | null>(null);

  // Profile fields (profiles)
  const [fullName, setFullName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');

  // Organization fields (organisations)
  const [orgId, setOrgId] = useState<string | null>(null);
  const [orgName, setOrgName] = useState('');
  const [orgSlug, setOrgSlug] = useState('');
  const [stripeAccount, setStripeAccount] = useState<string | null>(null);
  const [stripeOnboarded, setStripeOnboarded] = useState(false);

  // Feedback notifications
  const [message, setMessage] = useState({ type: '', text: '' });

  // 1. Fetch data on mount
  useEffect(() => {
    async function loadCreatorData() {
      try {
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError || !user) {
          router.push('/login');
          return;
        }
        setUserId(user.id);

        // Fetch both Profile and Owned Organization in parallel
        const [profileRes, orgRes] = await Promise.all([
          supabase
            .from('profiles')
            .select('full_name, avatar_url')
            .eq('id', user.id)
            .single(),
          supabase
            .from('organisations')
            .select('id, name, slug, stripe_account, stripe_onboarded')
            .eq('owner_user_id', user.id)
            .maybeSingle() // Returns null safely if they don't own an org yet
        ]);

        // Handle profile mapping
        if (profileRes.error && profileRes.error.code !== 'PGRST116') throw profileRes.error;
        if (profileRes.data) {
          setFullName(profileRes.data.full_name || '');
          setAvatarUrl(profileRes.data.avatar_url || '');
        }

        // Handle organization mapping
        if (orgRes.error) throw orgRes.error;
        if (orgRes.data) {
          setOrgId(orgRes.data.id);
          setOrgName(orgRes.data.name || '');
          setOrgSlug(orgRes.data.slug || '');
          setStripeAccount(orgRes.data.stripe_account);
          setStripeOnboarded(orgRes.data.stripe_onboarded);
        }
      } catch (error: any) {
        setMessage({ type: 'error', text: 'Failed to populate creator settings.' });
      } finally {
        setLoading(false);
      }
    }

    loadCreatorData();
  }, [router]);

  // Helper to auto-slugify text input
  const handleOrgNameChange = (nameValue: string) => {
    setOrgName(nameValue);
    const generatedSlug = nameValue
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
    setOrgSlug(generatedSlug);
  };

  // 2. Upload Avatar File
  const handleAvatarUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    try {
      setUploading(true);
      setMessage({ type: '', text: '' });

      if (!event.target.files || event.target.files.length === 0) return;
      const file = event.target.files[0];

      if (file.size > MAX_BYTES) {
        setMessage({ type: 'error', text: 'File too large (max 5MB)' });
        return;
      }
      if (!ALLOWED_TYPES.includes(file.type)) {
        setMessage({ type: 'error', text: 'Unsupported file type' });
        return;
      }

      const rawExt = file.name.split('.').pop()?.toLowerCase() || 'bin';
      const safeExt = rawExt.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
      
      const prefix = orgId ? `${orgId}` : `${userId}`;
      const key = `${prefix}/${crypto.randomUUID()}.${safeExt}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(key, file, { contentType: file.type, upsert: false });

      if (uploadError) throw uploadError;

      const { data: pub } = supabase.storage.from('avatars').getPublicUrl(key);
      setAvatarUrl(pub.publicUrl);
      setMessage({ type: 'success', text: 'New avatar uploaded! Save changes below to preserve it.' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Avatar upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  // 3. Save Profile & Business Updates
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setUpdating(true);
      setMessage({ type: '', text: '' });

      // Update Personal Profile
      const profilePromise = supabase.from('profiles').upsert({
        id: userId,
        full_name: fullName,
        avatar_url: avatarUrl,
        updated_at: new Date().toISOString(),
      });

      // Update or Insert Organization settings
      const orgData: any = {
        name: orgName,
        slug: orgSlug,
        owner_user_id: userId,
        updated_at: new Date().toISOString(),
      };
      if (orgId) orgData.id = orgId; // Upsert condition requires ID if existing

      const orgPromise = supabase.from('organisations').upsert(orgData).select('id').single();

      const [profileResult, orgResult] = await Promise.all([profilePromise, orgPromise]);

      if (profileResult.error) throw profileResult.error;
      if (orgResult.error) throw orgResult.error;

      if (orgResult.data) setOrgId(orgResult.data.id);

      setMessage({ type: 'success', text: 'All business settings updated successfully!' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Failed to update business configuration.' });
    } finally {
      setUpdating(false);
    }
  };

  // 4. Trigger Stripe Connect Onboarding Link Creation
  const handleStripeConnect = async () => {
    try {
      setMessage({ type: '', text: '' });
      // Call your backend API route (e.g., /api/stripe/connect) to initialize onboarding
      const response = await fetch('/api/stripe/connect', { 
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orgId })
      });
      const data = await response.json();
      
      if (data.url) {
        router.push(data.url); // Forward user to Stripe secure onboarding page
      } else {
        throw new Error(data.error || 'Failed to initiate Stripe connection.');
      }
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Stripe initialization failed.' });
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-500">Loading configurations...</div>;
  }

  return (
    <div className="max-w-2xl mx-auto mt-10 p-6 bg-white rounded-lg shadow-md border border-gray-100 mb-12">
      <h1 className="text-2xl font-bold mb-1 text-gray-800">Creator Hub</h1>
      <p className="text-sm text-gray-500 mb-6">Manage your brand profile, studio details, and payout distributions.</p>

      {message.text && (
        <div className={`p-3 rounded-md mb-6 text-sm ${
          message.type === 'success' ? 'bg-green-50 text-green-700 font-medium' : 'bg-red-50 text-red-700'
        }`}>
          {message.text}
        </div>
      )}

      {/* Brand Identity / Avatar Section */}
      <div className="flex flex-col sm:flex-row items-center gap-6 pb-6 mb-6 border-b border-gray-100">
        <div className="relative w-24 h-24">
          {avatarUrl ? (
            <img 
              src={avatarUrl} 
              alt="Brand Avatar" 
              className="w-24 h-24 rounded-full object-cover border border-gray-200 shadow-inner"
            />
          ) : (
            <div className="w-24 h-24 rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-500 font-semibold text-2xl">
              {orgName ? orgName.charAt(0).toUpperCase() : (fullName ? fullName.charAt(0).toUpperCase() : '?')}
            </div>
          )}
          {uploading && (
            <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center text-xs text-white backdrop-blur-[1px]">
              Uploading...
            </div>
          )}
        </div>
        
        <div className="text-center sm:text-left">
          <label className="cursor-pointer inline-block bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 text-sm font-medium py-1.5 px-4 rounded-md shadow-sm transition-colors mb-1">
            {uploading ? 'Uploading image...' : 'Change Logo / Photo'}
            <input 
              type="file" 
              className="hidden" 
              accept="image/*" 
              onChange={handleAvatarUpload} 
              disabled={uploading}
            />
          </label>
          <p className="text-xs text-gray-400">Square PNG, JPEG, WebP or GIF up to 5MB.</p>
        </div>
      </div>

      {/* Core Setup Form */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        
        {/* Personal Details Row */}
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-400 mb-3">Owner Information</h2>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Primary Owner Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              placeholder="e.g. Jane Doe"
              required
            />
          </div>
        </div>

        <hr className="border-gray-100" />

        {/* Studio / Org Details */}
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-400 mb-3">Studio Profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Organization / Brand Name</label>
              <input
                type="text"
                value={orgName}
                onChange={(e) => handleOrgNameChange(e.target.value)}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                placeholder="Creative Lab Co."
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Unique Slug URL</label>
              <div className="relative flex rounded-md shadow-sm">
                <span className="inline-flex items-center px-3 rounded-l-md border border-r-0 border-gray-300 bg-gray-50 text-gray-500 text-xs">
                  /
                </span>
                <input
                  type="text"
                  value={orgSlug}
                  onChange={(e) => setOrgSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                  className="w-full border border-gray-300 rounded-r-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  placeholder="creative-lab"
                  required
                />
              </div>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={updating}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2 px-4 rounded-md text-sm shadow-sm transition-colors disabled:bg-indigo-400"
        >
          {updating ? 'Saving all settings...' : 'Save Changes'}
        </button>
      </form>

      <hr className="my-6 border-gray-200" />

      {/* Stripe Connect Integration & Billing Section */}
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-400 mb-3">Payouts & Billing</h2>
        <div className="p-4 rounded-lg bg-gray-50 border border-gray-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm font-semibold text-gray-800">Stripe Marketplace Payouts</span>
              {stripeOnboarded ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                  Connected & Active
                </span>
              ) : stripeAccount ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-yellow-100 text-yellow-800">
                  Pending Setup
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-200 text-gray-800">
                  Not Connected
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 max-w-md">
              Connect your bank account via Stripe Connect to collect subscription revenue and handle automatic billing operations.
            </p>
            {stripeAccount && (
              <p className="text-xs font-mono text-gray-400 mt-1.5">Acct ID: {stripeAccount}</p>
            )}
          </div>

          <button
            type="button"
            onClick={handleStripeConnect}
            disabled={!orgId}
            className={`w-full sm:w-auto font-medium py-2 px-4 rounded-md text-sm shadow-sm transition-all text-center ${
              stripeOnboarded
                ? 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
                : 'bg-slate-900 text-white hover:bg-slate-800 disabled:bg-gray-300'
            }`}
          >
            {stripeOnboarded ? 'Manage Stripe Account' : 'Link Stripe Account'}
          </button>
        </div>
        {!orgId && (
          <p className="text-xs text-red-500 mt-2">
            * Please name and save your organization above before enabling Stripe Connect.
          </p>
        )}
      </div>
    </div>
  );
}