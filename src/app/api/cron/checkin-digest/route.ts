import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { resend, FROM_ADDRESS } from '@/lib/resend/client';
import { weekNumberForCohort } from '@/lib/activity/constants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Weekly check-in digest cron.
 *
 * Wired in vercel.json:
 *   { "path": "/api/cron/checkin-digest", "schedule": "0 10 * * 1" }
 *
 * Runs Mondays at 10:00 UTC — after the new week has started but giving
 * students the weekend to submit last week's reflection if they intended
 * to. For each open/running cohort, finds enrolled students who DIDN'T
 * submit a check-in for the PREVIOUS week, then emails the cohort's
 * instructor (org owner) a summary.
 *
 * Auth: same Bearer-token pattern as the lesson-drop cron.
 */

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

type CohortRow = {
  id: string;
  name: string;
  tenant_id: string;
  status: string;
  start_date: string;
};

type OrgRow = {
  id: string;
  name: string;
  owner_user_id: string;
};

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

  // Active cohorts. Includes start_date now so we can compute per-cohort
  // week numbers.
  const { data: cohorts, error: cErr } = await admin
    .from('cohorts')
    .select('id, name, tenant_id, status, start_date')
    .in('status', ['open', 'running'])
    .returns<CohortRow[]>();
  if (cErr) {
    return NextResponse.json({ error: cErr.message }, { status: 500 });
  }

  let emailsSent = 0;
  let cohortsProcessed = 0;
  let cohortsSkippedNotStarted = 0;
  const errors: string[] = [];

  // Group cohorts by tenant so each instructor gets one email covering
  // all their cohorts (rather than N emails).
  const byTenant = new Map<string, CohortRow[]>();
  for (const c of cohorts ?? []) {
    if (!byTenant.has(c.tenant_id)) byTenant.set(c.tenant_id, []);
    byTenant.get(c.tenant_id)!.push(c);
  }

  for (const [tenantId, tenantCohorts] of byTenant) {
    const { data: org } = await admin
      .from('organisations')
      .select('id, name, owner_user_id')
      .eq('id', tenantId)
      .single<OrgRow>();
    if (!org) continue;

    const { data: ownerProfile } = await admin
      .from('profiles')
      .select('id, email, full_name')
      .eq('id', org.owner_user_id)
      .maybeSingle();
    if (!ownerProfile?.email) {
      errors.push(`tenant ${tenantId}: owner has no email`);
      continue;
    }

    // Per cohort, find enrolled students who DIDN'T check in last week.
    const cohortReports: {
      cohort: CohortRow;
      weekNumber: number;
      missed: { id: string; name: string }[];
    }[] = [];

    for (const cohort of tenantCohorts) {
      cohortsProcessed++;

      // "Last week" for THIS cohort = current cohort-week - 1.
      // Week 0 = the cohort's first 7 days, week 1 = the next 7, etc.
      const currentWeek = weekNumberForCohort(cohort.start_date);
      const lastWeek = currentWeek - 1;

      // If the cohort is still in its first week (or hasn't started),
      // there's no "last week" to report on. Skip.
      if (lastWeek < 0) {
        cohortsSkippedNotStarted++;
        continue;
      }

      const { data: enrolments } = await admin
        .from('cohort_enrolments')
        .select('student_id')
        .eq('cohort_id', cohort.id);
      if (!enrolments || enrolments.length === 0) continue;

      const studentIds = enrolments.map((e) => e.student_id);

      const { data: checkins } = await admin
        .from('checkins')
        .select('student_id')
        .eq('cohort_id', cohort.id)
        .eq('week_number', lastWeek);
      const checkedIn = new Set(
        (checkins ?? []).map((c) => c.student_id),
      );

      const missedIds = studentIds.filter((id) => !checkedIn.has(id));
      if (missedIds.length === 0) continue;

      const { data: profiles } = await admin
        .from('profiles')
        .select('id, full_name, email')
        .in('id', missedIds);

      const missed = (profiles ?? []).map((p) => ({
        id: p.id,
        name: p.full_name || p.email || 'Student',
      }));

      cohortReports.push({ cohort, weekNumber: lastWeek, missed });
    }

    if (cohortReports.length === 0) continue;

    // Send one digest email to the instructor.
    try {
      const totalMissed = cohortReports.reduce(
        (n, r) => n + r.missed.length,
        0,
      );
      await resend.emails.send({
        from: FROM_ADDRESS,
        to: ownerProfile.email,
        subject: `Weekly check-ins: ${totalMissed} students missed`,
        html: digestHtml({
          orgName: org.name,
          reports: cohortReports,
          appUrl,
        }),
      });
      emailsSent++;
    } catch (err) {
      errors.push(
        `tenant ${tenantId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return NextResponse.json({
    ok: true,
    emailsSent,
    cohortsProcessed,
    cohortsSkippedNotStarted,
    errors,
  });
}

function digestHtml(p: {
  orgName: string;
  reports: { cohort: CohortRow; weekNumber: number; missed: { id: string; name: string }[] }[];
  appUrl: string;
}): string {
  const sections = p.reports
    .map(
      (r) => `
    <h3 style="margin: 24px 0 8px; font-size: 15px;">${escapeHtml(r.cohort.name)} — week ${r.weekNumber + 1} — ${r.missed.length} missed</h3>
    <ul style="margin: 0; padding-left: 20px; color: #333; line-height: 1.6;">
      ${r.missed.map((m) => `<li>${escapeHtml(m.name)}</li>`).join('')}
    </ul>`,
    )
    .join('');

  return `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; line-height: 1.5;">
      <p>Hi,</p>
      <p>Here are the students who didn't submit a weekly check-in for last week:</p>
      ${sections}
      <p style="margin: 24px 0; color: #666; font-size: 13px;">
        You can reach out individually or wait — students often catch up
        the following week.
      </p>
      <p style="color:#666;font-size:13px;margin-top:24px;">— ${escapeHtml(p.orgName)}</p>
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
