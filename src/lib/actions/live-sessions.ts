'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireCreator } from '@/lib/auth';
import { createMeeting } from '@/lib/zoom/client';
import { createAdminClient } from '@/lib/supabase/admin';
import { resend, FROM_ADDRESS } from '@/lib/resend/client';

const ScheduleSchema = z.object({
  cohort_id: z.string().uuid(),
  course_id: z.string().uuid(),
  title: z.string().min(2).max(200),
  description: z.string().max(2_000).optional().nullable(),
  scheduled_at: z
    .string()
    .min(1)
    .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date/time'),
  duration_min: z.coerce.number().int().min(5).max(480),
});

/**
 * Schedule a live session for a cohort. Creates a Zoom meeting on the
 * platform's S2S host user, inserts a live_sessions row with the join URL,
 * then emails every enrolled student the session details.
 *
 * Failure modes:
 *   - Zoom config missing → throws "ZOOM_X not configured".
 *   - Zoom API error → throws with Zoom's response body.
 *   - DB insert fails after Zoom meeting created → orphan meeting on Zoom
 *     side. Error message includes the meeting id so it can be deleted.
 *   - Email send fails for one or more students → logged, doesn't block
 *     the redirect. Creator can re-share the join URL manually.
 */
export async function scheduleLiveSession(formData: FormData): Promise<void> {
  const parsed = ScheduleSchema.safeParse({
    cohort_id: formData.get('cohort_id'),
    course_id: formData.get('course_id'),
    title: formData.get('title'),
    description: formData.get('description') || null,
    scheduled_at: formData.get('scheduled_at'),
    duration_min: formData.get('duration_min'),
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid input');
  }

  const { supabase, org } = await requireCreator();

  const { data: cohort, error: cErr } = await supabase
    .from('cohorts')
    .select('id, name, course_id')
    .eq('id', parsed.data.cohort_id)
    .eq('tenant_id', org.id)
    .maybeSingle();
  if (cErr) throw new Error(cErr.message);
  if (!cohort) throw new Error('Cohort not found');

  const startUtc = new Date(parsed.data.scheduled_at).toISOString();
  if (new Date(startUtc).getTime() < Date.now() - 60_000) {
    throw new Error('Scheduled time must be in the future.');
  }

  const meeting = await createMeeting({
    topic: parsed.data.title,
    startTimeIso: startUtc,
    durationMin: parsed.data.duration_min,
    agenda: parsed.data.description ?? '',
  });

  // Persist the session row. zoom_meeting_id stored as text since Zoom IDs
  // can exceed JS Number safety.
  const { data: inserted, error: insErr } = await supabase
    .from('live_sessions')
    .insert({
      tenant_id: org.id,
      cohort_id: parsed.data.cohort_id,
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      scheduled_at: startUtc,
      duration_min: parsed.data.duration_min,
      zoom_meeting_id: String(meeting.id),
      zoom_join_url: meeting.join_url,
      zoom_start_url: meeting.start_url,
    })
    .select('id')
    .single();
  if (insErr || !inserted) {
    throw new Error(
      `Meeting created on Zoom but DB write failed: ${insErr?.message}. Meeting id ${meeting.id} — delete manually in Zoom if not needed.`,
    );
  }

  // Notify enrolled students. Caught + logged — an email outage shouldn't
  // block the redirect or undo the scheduling.
  await notifyEnrolledStudents({
    sessionId: inserted.id,
    cohortId: parsed.data.cohort_id,
    cohortName: cohort.name,
    orgName: org.name,
    title: parsed.data.title,
    description: parsed.data.description ?? null,
    scheduledAtIso: startUtc,
    durationMin: parsed.data.duration_min,
    joinUrl: meeting.join_url,
  }).catch((err) => {
    console.error('[session email] notification failed:', err);
  });

  revalidatePath(
    `/courses/${parsed.data.course_id}/cohorts/${parsed.data.cohort_id}/sessions`,
  );
  redirect(
    `/courses/${parsed.data.course_id}/cohorts/${parsed.data.cohort_id}/sessions`,
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Student notification email.
//
// Uses the admin client to read enrolments + profiles (cross-tenant data
// the creator-scoped supabase client can't read in one query). Sends to
// each student individually — Resend doesn't reveal recipients to each
// other since we're not BCC-ing.
//
// Per-student try/catch: one bad email address doesn't break the rest.
// ───────────────────────────────────────────────────────────────────────────

async function notifyEnrolledStudents(p: {
  sessionId: string;
  cohortId: string;
  cohortName: string;
  orgName: string;
  title: string;
  description: string | null;
  scheduledAtIso: string;
  durationMin: number;
  joinUrl: string;
}): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[session email] RESEND_API_KEY not set; skipping');
    return;
  }

  const admin = createAdminClient();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');

  const { data: enrolments } = await admin
    .from('cohort_enrolments')
    .select('student_id')
    .eq('cohort_id', p.cohortId);
  if (!enrolments || enrolments.length === 0) return;

  const studentIds = enrolments.map((e) => e.student_id);
  const { data: profiles } = await admin
    .from('profiles')
    .select('id, email, full_name')
    .in('id', studentIds);
  if (!profiles || profiles.length === 0) return;

  const sessionsUrl = `${appUrl}/learn/${p.cohortId}/sessions`;

  // Render HTML once — same content goes to all students.
  const html = sessionScheduledHtml({
    orgName: p.orgName,
    cohortName: p.cohortName,
    title: p.title,
    description: p.description,
    scheduledAtIso: p.scheduledAtIso,
    durationMin: p.durationMin,
    joinUrl: p.joinUrl,
    sessionsUrl,
  });

  for (const profile of profiles) {
    if (!profile.email) continue;
    try {
      await resend.emails.send({
        from: FROM_ADDRESS,
        to: profile.email,
        subject: `New live session: ${p.title}`,
        html: personaliseGreeting(html, profile.full_name),
      });
    } catch (err) {
      console.error(
        `[session email] ${profile.email}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}

/**
 * Swap the placeholder greeting with the student's name. Cheaper than
 * re-rendering the full HTML per recipient.
 */
function personaliseGreeting(html: string, fullName: string | null): string {
  const greeting = fullName ? `Hi ${escapeHtml(fullName)},` : 'Hi,';
  return html.replace('__GREETING__', greeting);
}

function sessionScheduledHtml(p: {
  orgName: string;
  cohortName: string;
  title: string;
  description: string | null;
  scheduledAtIso: string;
  durationMin: number;
  joinUrl: string;
  sessionsUrl: string;
}): string {
  const start = new Date(p.scheduledAtIso);
  const end = new Date(start.getTime() + p.durationMin * 60_000);

  const dateLine = start.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const timeLine = `${start.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })} – ${end.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })} (${p.durationMin} min)`;

  return `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; line-height: 1.5; color: #1e293b;">
      <p>__GREETING__</p>
      <p>A new live session has been scheduled for <strong>${escapeHtml(p.cohortName)}</strong>.</p>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px 20px;margin:20px 0;">
        <div style="font-size:18px;font-weight:600;color:#0f172a;margin-bottom:8px;">
          ${escapeHtml(p.title)}
        </div>
        <div style="font-size:14px;color:#475569;margin-bottom:2px;">
          ${dateLine}
        </div>
        <div style="font-size:14px;color:#475569;">
          ${timeLine}
        </div>
        ${
          p.description
            ? `<div style="font-size:14px;color:#334155;margin-top:12px;padding-top:12px;border-top:1px solid #e2e8f0;white-space:pre-wrap;">${escapeHtml(p.description)}</div>`
            : ''
        }
      </div>

      <p style="margin: 28px 0;">
        <a href="${p.joinUrl}" style="background:#2563eb;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">
          Join Zoom meeting
        </a>
      </p>

      <p style="color:#64748b;font-size:13px;">
        You can also see all upcoming sessions for this cohort at:<br/>
        <a href="${p.sessionsUrl}" style="color:#2563eb;">${p.sessionsUrl}</a>
      </p>

      <p style="color:#64748b;font-size:13px;margin-top:32px;">— ${escapeHtml(p.orgName)}</p>
    </div>
  `;
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}