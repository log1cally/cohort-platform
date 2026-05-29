import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'application/pdf', 'text/plain', 'text/markdown',
  'application/zip', 'application/x-zip-compressed',
]);

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  const form = await req.formData();
  const file = form.get('file');
  const lessonId = String(form.get('lesson_id') ?? '');
  if (!(file instanceof File) || !lessonId) {
    return NextResponse.json({ error: 'Missing file or lesson_id' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'File too large (max 10MB)' }, { status: 400 });
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return NextResponse.json({ error: `Unsupported file type: ${file.type}` }, { status: 400 });
  }

  const { data: lesson, error: lErr } = await supabase
    .from('lessons')
    .select('id, tenant_id')
    .eq('id', lessonId)
    .single();
  if (lErr || !lesson) {
    return NextResponse.json({ error: 'Lesson not available' }, { status: 403 });
  }

  const ext = file.name.includes('.')
    ? file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase()
    : 'bin';
  const safeExt = ext.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  const path = `${lesson.tenant_id}/${lesson.id}/${user.id}/${crypto.randomUUID()}.${safeExt}`;

  const { error: upErr } = await supabase.storage
    .from('submission-files')
    .upload(path, file, {
      contentType: file.type,
      cacheControl: '3600',
      upsert: false,
    });
  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 500 });
  }

  const { data: signed } = await supabase.storage
  .from('submission-files')
  .createSignedUrl(path, 60 * 60 * 24 * 365);   // 1 year
  return NextResponse.json({ url: signed?.signedUrl });
}