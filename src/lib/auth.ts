import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

/**
 * Resolve the currently-authenticated creator's user, profile, and
 * organisation. The handle_new_user trigger creates an organisation for
 * every new creator at signup, so this should always find one for a
 * legitimately-signed-up creator.
 *
 * Redirects on failure (defence in depth — middleware also gates these
 * paths, but server actions can be hit even when middleware is bypassed).
 */
export async function requireCreator() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, email, full_name, role')
    .eq('id', user.id)
    .single();

  if (!profile || profile.role !== 'creator') redirect('/');

  const { data: org } = await supabase
    .from('organisations')
    .select('*')
    .eq('owner_user_id', user.id)
    .single();

  // Trigger creates this row automatically — but if signup somehow
  // skipped it (manual user insert, migration), surface a clear error.
  if (!org) {
    throw new Error(
      'No organisation found for creator. Expected handle_new_user trigger to have created one.',
    );
  }

  return { supabase, user, profile, org };
}
