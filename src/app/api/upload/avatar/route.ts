import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const MAX_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/**
 * POST /api/upload/avatar
 * multipart/form-data: field "file".
 * Uploads to the `avatars` bucket under `<user_id>/<uuid>.<ext>`.
 * Storage RLS verifies the first path segment matches auth.uid().
 *
 * Works for any signed-in user (student OR creator). The bucket is public-
 * read, so the returned publicUrl is directly usable in <img src>.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const form = await req.formData();
  const file = form.get('file');

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'file is required' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: 'File too large (max 5MB)' },
      { status: 413 },
    );
  }
  if (!ALLOWED.includes(file.type)) {
    return NextResponse.json(
      { error: 'Unsupported file type' },
      { status: 415 },
    );
  }

  const rawExt = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const safeExt = rawExt.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  const key = `${user.id}/${crypto.randomUUID()}.${safeExt}`;

  const bytes = new Uint8Array(await file.arrayBuffer());

  const { error } = await supabase.storage
    .from('avatars')
    .upload(key, bytes, { contentType: file.type, upsert: false });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const { data: pub } = supabase.storage.from('avatars').getPublicUrl(key);

  return NextResponse.json({ publicUrl: pub.publicUrl, key });
}
