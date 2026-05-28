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

  const { data: { user }, error: userErr } = await supabase.auth.getUser();
  console.log('[requireCreator] user:', user?.id ?? 'NONE', '| userErr:', userErr?.message ?? 'none');

  if (!user) redirect('/login');

  const { data: profile, error: pErr } = await supabase
    .from('profiles').select('id, email, full_name, role').eq('id', user.id).single();
  console.log('[requireCreator] profile:', profile?.role ?? 'NONE', '| pErr:', pErr?.message ?? 'none');

  if (!profile || profile.role !== 'creator') redirect('/');

  const { data: org, error: oErr } = await supabase
    .from('organisations').select('*').eq('owner_user_id', user.id).single();
  console.log('[requireCreator] org:', org?.id ?? 'NONE', '| oErr:', oErr?.message ?? 'none');

  if (!org) throw new Error('No organisation found for creator. ...');

  return { supabase, user, profile, org };
}
