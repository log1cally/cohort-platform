import { NextResponse, type NextRequest } from 'next/server';
import { requireCreator } from '@/lib/auth';

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export async function POST(req: NextRequest) {
  const { supabase, org } = await requireCreator();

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

  const rawExt = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const safeExt = rawExt.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  
  // Consistently use org.id as the folder prefix like your cover upload does
  const key = `${org.id}/${crypto.randomUUID()}.${safeExt}`;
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