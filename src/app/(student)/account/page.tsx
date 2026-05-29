'use client';

import { useState, useEffect, ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client'

interface Profile {
  full_name: string;
  avatar_url: string;
}

const MAX_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export default function AccountPage() {
  const router = useRouter();
  const supabase = createClient();
  
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null); // Kept for bucket path structuring if required by RLS
  
  const [fullName, setFullName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });

  // Fetch user session and public profile data on mount
  useEffect(() => {
    async function loadUserData() {
      try {
        // 1. Get authenticated user
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError || !user) {
          router.push('/login'); // Redirect if unauthenticated
          return;
        }
        setUserId(user.id);

        // Optional: If your avatar bucket RLS relies on the user's organization context like course-covers did
        // Adjust this query if organization mapping lives elsewhere
        const { data: orgUser } = await supabase
          .from('organization_users') 
          .select('organization_id')
          .eq('user_id', user.id)
          .single();
        
        if (orgUser) setOrgId(orgUser.organization_id);

        // 2. Fetch public profile
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('full_name, avatar_url')
          .eq('id', user.id) // Assuming profiles shares the auth.users UUID
          .single();

        if (profileError && profileError.code !== 'PGRST116') {
          throw profileError;
        }

        if (profile) {
          setFullName(profile.full_name || '');
          setAvatarUrl(profile.avatar_url || '');
        }
      } catch (error: any) {
        setMessage({ type: 'error', text: 'Failed to load profile data.' });
      } finally {
        setLoading(false);
      }
    }

    loadUserData();
  }, [supabase, router]);

  // Handle Avatar File Upload
  const handleAvatarUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    try {
      setUploading(true);
      setMessage({ type: '', text: '' });

      if (!event.target.files || event.target.files.length === 0) {
        return;
      }
      const file = event.target.files[0];

      // Client-side validation mirroring your API requirements
      if (file.size > MAX_BYTES) {
        setMessage({ type: 'error', text: 'File too large (max 5MB)' });
        return;
      }
      if (!ALLOWED_TYPES.includes(file.type)) {
        setMessage({ type: 'error', text: 'Unsupported file type' });
        return;
      }

      // Generate secure path key
      const rawExt = file.name.split('.').pop()?.toLowerCase() || 'bin';
      const safeExt = rawExt.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
      
      // Paths follow orgId context if available, falling back to userId for safety
      const prefix = orgId ? `${orgId}` : `${userId}`;
      const key = `${prefix}/${crypto.randomUUID()}.${safeExt}`;

      // Upload directly using client-side Supabase client
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(key, file, { contentType: file.type, upsert: false });

      if (uploadError) throw uploadError;

      // Get public URL
      const { data: pub } = supabase.storage
        .from('avatars')
        .getPublicUrl(key);

      setAvatarUrl(pub.publicUrl);
      setMessage({ type: 'success', text: 'Avatar uploaded! Save profile to commit changes.' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  // Update profile text fields
  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
        setUpdating(true);
        setMessage({ type: '', text: '' });

        // Changed from .upsert() to .update()
        const { error } = await supabase
        .from('profiles')
        .update({
            full_name: fullName,
            avatar_url: avatarUrl,
            // updated_at: new Date().toISOString(), // Include this if your schema has an updated_at column
        })
        .eq('id', userId); // Identifies the specific row to update

        if (error) throw error;
        setMessage({ type: 'success', text: 'Profile updated successfully!' });
    } catch (error: any) {
        setMessage({ type: 'error', text: error.message || 'Failed to update profile.' });
    } finally {
        setUpdating(false);
    }
};

  // Sign out handler
  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.refresh();
    router.push('/login'); // or your landing page
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-500">Loading your profile...</div>;
  }

  return (
    <div className="max-w-xl mx-auto mt-10 p-6 bg-white rounded-lg shadow-md border border-gray-100">
      <h1 className="text-2xl font-bold mb-6 text-gray-800">Account Settings</h1>

      {message.text && (
        <div className={`p-3 rounded-md mb-4 text-sm ${
          message.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
        }`}>
          {message.text}
        </div>
      )}

      {/* Avatar Section */}
      <div className="flex flex-col items-center mb-8 pb-6 border-b border-gray-100">
        <div className="relative w-24 h-24 mb-4">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img 
              src={avatarUrl} 
              alt="Avatar" 
              className="w-24 h-24 rounded-full object-cover border border-gray-200"
            />
          ) : (
            <div className="w-24 h-24 rounded-full bg-gray-200 flex items-center justify-center text-gray-400 font-semibold text-xl">
              {fullName ? fullName.charAt(0).toUpperCase() : '?'}
            </div>
          )}
          {uploading && (
            <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center text-xs text-white">
              Uploading...
            </div>
          )}
        </div>
        
        <label className="cursor-pointer bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 text-sm font-medium py-1.5 px-4 rounded-md shadow-sm transition-colors">
          {uploading ? 'Processing...' : 'Change Avatar'}
          <input 
            type="file" 
            className="hidden" 
            accept="image/*" 
            onChange={handleAvatarUpload} 
            disabled={uploading}
          />
        </label>
      </div>

      {/* Profile Form */}
      <form onSubmit={handleUpdateProfile} className="space-y-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="John Doe"
            required
          />
        </div>

        <button
          type="submit"
          disabled={updating}
          className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded-md text-sm shadow-sm transition-colors disabled:bg-blue-400"
        >
          {updating ? 'Saving changes...' : 'Save Profile'}
        </button>
      </form>

      <hr className="my-6 border-gray-200" />

      {/* Account Actions Section */}
      <div className="flex flex-col sm:flex-row sm:justify-between items-center gap-4">
        <button
          onClick={() => router.push('/reset')}
          className="w-full sm:w-auto bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium py-2 px-4 rounded-md text-sm transition-colors"
        >
          Change Password
        </button>

        <button
          onClick={handleSignOut}
          className="w-full sm:w-auto bg-red-50 hover:bg-red-100 text-red-600 font-medium py-2 px-4 rounded-md text-sm transition-colors"
        >
          Log Out
        </button>
      </div>
    </div>
  );
}