import { NextResponse, type NextRequest } from 'next/server';
import { requireCreator } from '@/lib/auth';

const MAX_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/**
 * POST /api/upload/cover
 * multipart/form-data: field "file", optional "course_id".
 * Uploads to course-covers bucket under `<tenant_id>/[course_id/]<uuid>.<ext>`.
 * Storage RLS verifies the first path segment matches an org the user owns.
 */
export async function POST(req: NextRequest) {
  const { supabase, org } = await requireCreator();

  const form = await req.formData();
  const file = form.get('file');
  const courseId = form.get('course_id');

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
  const prefix = courseId ? `${org.id}/${courseId}` : `${org.id}`;
  const key = `${prefix}/${crypto.randomUUID()}.${safeExt}`;

  const bytes = new Uint8Array(await file.arrayBuffer());

  const { error } = await supabase.storage
    .from('course-covers')
    .upload(key, bytes, { contentType: file.type, upsert: false });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const { data: pub } = supabase.storage
    .from('course-covers')
    .getPublicUrl(key);

  return NextResponse.json({ publicUrl: pub.publicUrl, key });
}
