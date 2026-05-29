import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server'; // Assumes you have a server client helper

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();

    // 1. Get the authenticated user session safely without redirecting on failure
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 2. Validate form inputs
    const form = await req.formData();
    const file = form.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'file is required' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'File too large (max 5MB)' }, { status: 413 });
    }
    if (!ALLOWED.includes(file.type)) {
      return NextResponse.json({ error: 'Unsupported file type' }, { status: 415 });
    }

    // 3. Fallback Pathing logic: Check if user owns an organization
    let folderPrefix = user.id; // Default to user's UUID for normal students
    
    try {
      const { data: org } = await supabase
        .from('organisations')
        .select('id')
        .eq('owner_user_id', user.id)
        .maybeSingle();

      if (org?.id) {
        folderPrefix = org.id; // If they are a creator, isolate by their org ID
      }
    } catch (dbErr) {
      // Quietly fall back if your database schema lacks the organisations table layout entirely
      console.warn("Organisations fallback check bypassed:", dbErr);
    }

    // 4. Construct unique storage path keys
    const rawExt = file.name.split('.').pop()?.toLowerCase() || 'bin';
    const safeExt = rawExt.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
    const key = `${folderPrefix}/${crypto.randomUUID()}.${safeExt}`;
    
    const bytes = new Uint8Array(await file.arrayBuffer());

    // 5. Fire upload to bucket through server execution scope
    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(key, bytes, { contentType: file.type, upsert: false });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }

    const { data: pub } = supabase.storage.from('avatars').getPublicUrl(key);

    return NextResponse.json({ publicUrl: pub.publicUrl, key });

  } catch (err: any) {
    console.error("AVATAR_UPLOAD_ROUTE_ERROR:", err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}