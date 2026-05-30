import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { resend, FROM_ADDRESS } from '@/lib/resend/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Daily lesson-drop cron.
 *
 * Wired in vercel.json:
 *   { "path": "/api/cron/lesson-drop", "schedule": "0 9 * * *" }
 *
 * Authenticated by CRON_SECRET. Vercel Cron sets the header automatically;
 * manual invocations must include `Authorization: Bearer <CRON_SECRET>`.
 *
 * Logic for "drips today":
 *   For each running cohort (status in 'open','running') with start_date
 *   such that (current_date - start_date) >= 0, find lessons where
 *   drip_day = (current_date - cohort.start_date). For each such lesson,
 *   email every enrolled student.
 *
 * Idempotency: we record each successful send in activity_events
 * (kind='lesson_drop_email') keyed by (cohort_id, lesson_id, student_id, day).
 * Re-runs of the cron on the same day skip already-sent rows.
 */
function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export async function GET(req: NextRequest) {
  const auth = req.headers.get('authorization');
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: 'CRON_SECRET not configured' },
      { status: 500 },
    );
  }
  if (auth !== `Bearer ${secret}`) return unauthorized();

  if (!process.env.RESEND_API_KEY) {
    return NextResponse.json(
      { error: 'RESEND_API_KEY not configured' },
      { status: 500 },
    );
  }

  const admin = createAdminClient();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');

  // Compute today's drip set per cohort. We do this in a few small queries
  // rather than one big join to keep behaviour easy to reason about.
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const { data: cohorts, error: cErr } = await admin
    .from('cohorts')
    .select('id, name, start_date, course_id, tenant_id, status')
    .in('status', ['open', 'running']);
  if (cErr) {
    return NextResponse.json({ error: cErr.message }, { status: 500 });
  }

  let sent = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const cohort of cohorts ?? []) {
    const start = new Date(cohort.start_date);
    start.setUTCHours(0, 0, 0, 0);
    const dayIndex = Math.floor(
      (today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (dayIndex < 0) continue; // cohort hasn't started

    // Lessons dripping today on this course.
    const { data: lessons } = await admin
      .from('lessons')
      .select('id, title, drip_day, course_id')
      .eq('course_id', cohort.course_id)
      .eq('drip_day', dayIndex);
    if (!lessons || lessons.length === 0) continue;

    // Enrolments + student emails for this cohort.
    const { data: enrolments } = await admin
      .from('cohort_enrolments')
      .select('student_id')
      .eq('cohort_id', cohort.id);
    if (!enrolments || enrolments.length === 0) continue;

    const studentIds = enrolments.map((e) => e.student_id);
    const { data: profiles } = await admin
      .from('profiles')
      .select('id, email, full_name')
      .in('id', studentIds);
    const profileMap = new Map(
      (profiles ?? []).map((p) => [p.id, p] as const),
    );

    const dayKey = today.toISOString().slice(0, 10); // YYYY-MM-DD

    for (const lesson of lessons) {
      for (const enrolment of enrolments) {
        const profile = profileMap.get(enrolment.student_id);
        if (!profile?.email) {
          skipped++;
          continue;
        }

        // Idempotency check.
        const eventKey = {
          cohort_id: cohort.id,
          lesson_id: lesson.id,
          student_id: enrolment.student_id,
          day: dayKey,
        };
        const { data: existing } = await admin
          .from('activity_events')
          .select('id')
          .eq('tenant_id', cohort.tenant_id)
          .eq('kind', 'lesson_drop_email')
          .contains('payload', eventKey)
          .maybeSingle();
        if (existing) {
          skipped++;
          continue;
        }

        const lessonUrl = `${appUrl}/learn/${cohort.id}/${lesson.id}`;

        try {
          await resend.emails.send({
            from: FROM_ADDRESS,
            to: profile.email,
            subject: `New lesson: ${lesson.title}`,
            html: `
              <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px;">
                <h2 style="margin: 0 0 16px;">${escapeHtml(lesson.title)}</h2>
                <p>Today&rsquo;s lesson in <strong>${escapeHtml(cohort.name)}</strong> is ready.</p>
                <p style="margin: 24px 0;">
                  <a href="${lessonUrl}" style="background:#0a0a0a;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;">
                    Open lesson
                  </a>
                </p>
                <p style="color:#666;font-size:13px;">Or paste this link in your browser:<br/>${lessonUrl}</p>
              </div>
            `,
          });

          await admin.from('activity_events').insert({
            tenant_id: cohort.tenant_id,
            actor_user_id: enrolment.student_id,
            kind: 'lesson_drop_email',
            payload: eventKey,
          });
          sent++;
        } catch (err) {
          errors.push(
            `${profile.email}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    sent,
    skipped,
    errors,
    date: today.toISOString().slice(0, 10),
  });
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
