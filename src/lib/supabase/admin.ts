import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

/**
 * Service-role client. BYPASSES RLS — only use server-side from trusted
 * contexts (Stripe webhook, cron). Never import into client components.
 */
export function createAdminClient() {
  console.log("--- ADMIN CLIENT DIAGNOSTIC ---");
  console.log("URL exists:", !!process.env.NEXT_PUBLIC_SUPABASE_URL);
  console.log("Service Key exists:", !!process.env.SUPABASE_SERVICE_ROLE_KEY);
  console.log("Service Key length:", process.env.SUPABASE_SERVICE_ROLE_KEY?.length || 0);
  console.log("-------------------------------");

  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
