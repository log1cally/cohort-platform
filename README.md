# Cohort Platform

A multi-tenant marketplace for cohort-based courses. Creators sign up, onboard with Stripe Connect, author courses with dripping lessons and assignments, open paid cohorts, and review submissions with AI-assisted feedback. Students discover courses, enrol via Stripe, work through lessons as they unlock, attend Zoom live sessions, submit weekly check-ins, and climb a real-time leaderboard.

**Live**: https://cohort-platform-wine.vercel.app

## Stack

Next.js 15 (App Router) · Supabase (Postgres + RLS + Realtime + Storage) · Stripe Connect Standard (test mode) · Anthropic Claude · Resend · Zoom Server-to-Server OAuth · Vercel (hosting + cron) · Tailwind (mobile-first + dark mode) · Zod.

## Testing notes

- **Stripe is in test mode.** Use card `4242 4242 4242 4242` (any future date, any CVC, UK postcode like `EX1 1AA`).
- **Resend uses the sandbox sender** (`onboarding@resend.dev`) — only delivers to the email tied to my Resend account. Domain verification is the one piece deliberately deferred for v1.
- **Email confirmation is disabled** in Supabase so multiple test accounts can be created from one inbox via `+` aliases. Re-enable before launch.
- **Dark mode toggle** is in the navbar. The entire app is dark-mode aware.

## End-to-end journey (and which code runs each step)

| # | Step | Key files |
|---|------|-----------|
| 1 | Visitor signs up as a creator | `app/(public)/signup/page.tsx` → DB trigger `handle_new_user` creates `profiles` + `organisations` row. Email confirmation hits `app/(public)/auth/callback/route.ts` |
| 2 | Creator completes Stripe onboarding | `app/(creator)/onboarding/stripe/page.tsx` + `lib/actions/org.ts:startStripeOnboarding` → `lib/stripe/connect.ts:createConnectAccount` |
| 3 | Creator authors a course (title, description, cover image), adds drip-day lessons, attaches an assignment | `app/(creator)/courses/[id]/page.tsx` + `app/(creator)/courses/[id]/lessons/[lesson_id]/page.tsx` + `lib/actions/{courses,lessons,assignments}.ts`. Cover upload via `app/api/upload/cover/route.ts` to public bucket; URL persisted by `setCourseCoverImage` server action |
| 4 | Creator opens a paid cohort | `app/(creator)/courses/[id]/cohorts/new/page.tsx` + `lib/actions/cohorts.ts:createCohort` → creates Stripe Product/Price on the connected account, rolls back if DB write fails |
| 5 | Course publishes; public page at `/c/[org]/[course]` | `app/(public)/c/[org_slug]/[course_slug]/page.tsx` + `SECURITY DEFINER` helpers `is_course_published`, `org_has_public_offering` for anon RLS. Discover marketplace at `app/(public)/discover/page.tsx` |
| 6 | Student enrols via Stripe Checkout | `lib/stripe/connect.ts:createCohortCheckoutSession` → webhook at `app/api/webhook/stripe/route.ts` upserts `cohort_enrolments` and sends enrolment confirmation email. Already-enrolled guard in `lib/actions/checkout.ts` prevents double-charge |
| 7 | Student accesses cohort + submits assignment | `app/(student)/learn/[cohort_id]/page.tsx` shows lessons with completion ticks. `app/(student)/learn/[cohort_id]/[lesson_id]/page.tsx` handles submission. `lib/actions/submissions.ts:submitAssignment` writes the row and records `assignment_submitted` activity. Files upload via `app/api/upload/submission/route.ts` to private bucket; signed URL persisted. AI draft fired via `/api/ai/feedback` in the background |
| 8 | AI drafts feedback; creator reviews + approves; student receives email and re-reads it in-app | `app/api/ai/feedback/route.ts` (Claude call) → `app/(creator)/courses/[id]/lessons/[lesson_id]/submissions/[submission_id]/page.tsx` (review UI) + `components/submissions/submission-review.tsx` (client) → `lib/actions/feedback.ts:approveSubmission` (Resend email + redirect back to submissions list). Student sees approved feedback inline on the lesson page |
| 9 | Creator schedules a live session for tomorrow; enrolled students get a session-scheduled email | `app/(creator)/courses/[id]/cohorts/[cohort_id]/sessions/new/page.tsx` + `lib/actions/live-sessions.ts:scheduleLiveSession` → `lib/zoom/client.ts:createMeeting` (S2S OAuth) → per-student Resend notify with the join URL. Students see the session at `app/(student)/learn/[cohort_id]/sessions/page.tsx` (join URL only — `zoom_start_url` deliberately omitted) |
| 10 | Creator views per-cohort student progress | `app/(creator)/courses/[id]/cohorts/[cohort_id]/students/page.tsx` — roster + per-student progress bars for lessons, assignments, sessions, and check-ins. Total points sum from `activity_events` |
| 11 | Student completes weekly check-in; leaderboard updates live | `app/(student)/learn/[cohort_id]/checkin/page.tsx` + `lib/actions/student-activity.ts:submitCheckin` uses `week_number` keyed off `cohort.start_date`. Leaderboard at `app/(student)/learn/[cohort_id]/leaderboard/page.tsx` + `components/leaderboard/leaderboard.tsx` subscribes to `postgres_changes` on `activity_events` |

Every step works on mobile (`grid-cols-1` baseline + responsive breakpoints, `text-base` inputs to avoid iOS zoom, 44px tap targets, native pickers). Every page also supports dark mode via Tailwind's `dark:` variant on `bg`, `text`, and `border` classes.

## Background jobs

Two Vercel cron schedules in `vercel.json`:

- **`/api/cron/lesson-drop`** (`app/api/cron/lesson-drop/route.ts`) — daily 09:00 UTC. Emails students whose lessons drop today.
- **`/api/cron/checkin-digest`** (`app/api/cron/checkin-digest/route.ts`) — Mondays 10:00 UTC. Emails instructors a per-cohort list of students who missed last week's check-in. Uses `week_number` keyed off each cohort's `start_date`, not calendar weeks.

Both authenticated by `Authorization: Bearer ${CRON_SECRET}`.

## Bonus: Discovery page

`app/(public)/discover/page.tsx` — a public marketplace at `/discover`. Lists every published course across all creators with at least one cohort starting today or later. Server-side title search. Sorted by soonest cohort. No login required. Documented as beyond-v1-scope.

## Security model

| Layer | What it protects |
|---|---|
| Route groups | `(authed)`, `(creator)`, `(student)`, `(public)` enforce auth + role at the route segment level via `middleware.ts` |
| Supabase RLS policies | Row access per user/role on every table |
| Postgres `GRANT`s | Table-level access — the foundation RLS rests on; missing grants caused 403s in early testing |
| `SECURITY DEFINER` helpers | Avoid 42P17 policy recursion while keeping logic in DB |
| Service role | Server-only via `lib/supabase/admin.ts` — never reaches the browser; used in cron + webhook handlers |
| Stripe webhook signature verification | Every event verified before any DB mutation |
| CRON_SECRET + AI_FEEDBACK_SECRET | Bearer auth on internal HTTP endpoints |
| Two-bucket storage model | Public (covers, avatars) uses `getPublicUrl`. Private (submission-files) uses `createSignedUrl` with 1hr expiry. Three separate routes under `app/api/upload/` |
| Storage path scoping | `<user_id>/…` (avatars), `<tenant>/<course>/…` (covers), `<tenant>/<lesson>/<student>/…` (submissions) |
| Application-layer column filtering | Student session queries omit `zoom_start_url` (host-control link) |
| Zod on every server action | Inputs in `lib/actions/` validated before any DB call |
| Already-enrolled guard | `startCheckout` checks for existing enrolment before creating a new Stripe session — defence against double-charge from stale UI tabs |

## Folder layout
## Folder layout

```text
src/
├── middleware.ts                    Edge auth gate
│
├── app/
│   ├── layout.tsx                   Root layout + theme provider
│   ├── page.tsx                     Marketing landing
│   ├── globals.css                  Tailwind base + dark mode tokens
│   ├── error.tsx                    Global error boundary
│   ├── robots.ts
│   │
│   ├── (authed)/                    Logged-in only, role-agnostic
│   │   └── account/                 Personal profile (both roles)
│   │
│   ├── (creator)/                   Creator role required
│   │   ├── dashboard/               Course list
│   │   ├── onboarding/stripe/       Stripe Connect setup
│   │   ├── settings/                Org + Stripe management
│   │   └── courses/
│   │       ├── new/                 Course creation
│   │       └── [id]/                Course editor
│   │           ├── cohorts/
│   │           │   ├── new/         Cohort creation form
│   │           │   └── [cohort_id]/
│   │           │       ├── sessions/    Live sessions list + create
│   │           │       └── students/    Per-cohort progress
│   │           └── lessons/[lesson_id]/
│   │               ├── page.tsx         Lesson + assignment editor
│   │               └── submissions/     Submissions list
│   │                   └── [submission_id]/   AI-assisted review
│   │
│   ├── (public)/                    Anonymous-accessible
│   │   ├── login/
│   │   ├── signup/
│   │   ├── reset/                   Password reset + confirm
│   │   ├── auth/callback/           Supabase auth callback
│   │   ├── discover/                Public marketplace (bonus)
│   │   └── c/[org_slug]/            Public org page
│   │       └── [course_slug]/       Public course landing + enrol
│   │
│   ├── (student)/                   Student role required
│   │   └── learn/
│   │       └── [cohort_id]/         Cohort home
│   │           ├── [lesson_id]/     Lesson view + submission
│   │           ├── sessions/        Student sessions (join URLs)
│   │           ├── checkin/         Weekly reflection form
│   │           └── leaderboard/     Realtime-updating leaderboard
│   │
│   └── api/
│       ├── ai/feedback/             Claude draft endpoint
│       ├── cron/
│       │   ├── lesson-drop/         Daily lesson email cron
│       │   └── checkin-digest/      Weekly missed-checkin cron
│       ├── upload/
│       │   ├── avatar/              Avatar uploads (public bucket)
│       │   ├── cover/               Cover uploads (public bucket)
│       │   └── submission/          Submission uploads (private)
│       └── webhook/stripe/          Stripe Connect webhook
│
├── components/
│   ├── nav.tsx                      Global navigation
│   ├── shell.tsx                    CreatorShell + PageHeader
│   ├── theme-toggle.tsx             Light/dark switcher
│   ├── logout-button.tsx
│   ├── ui/                          Primitives (button, card, input)
│   ├── courses/                     Authoring components
│   │   ├── course-edit-form.tsx
│   │   ├── cover-upload.tsx
│   │   ├── lesson-edit-form.tsx
│   │   ├── lesson-list.tsx
│   │   └── assignment-editor.tsx
│   ├── learn/                       Student-side components
│   │   ├── submission-form.tsx
│   │   ├── complete-lesson-button.tsx
│   │   └── attendance-button.tsx
│   ├── leaderboard/                 Realtime leaderboard client
│   ├── sessions/                    Copy-to-clipboard button
│   └── submissions/
│       └── submission-review.tsx    Creator review UI (client)
│
├── lib/
│   ├── auth.ts                      requireCreator helper
│   ├── utils.ts                     cn, formatMoney, formatDate
│   │
│   ├── actions/                     Zod-validated server actions
│   │   ├── courses.ts               create/update + setCoverImage
│   │   ├── lessons.ts               add, reorder, delete, upsertAssignment
│   │   ├── cohorts.ts               createCohort
│   │   ├── checkout.ts              startCheckout + enrolment guard
│   │   ├── feedback.ts              saveDraft, approve, requestRevision
│   │   ├── ai-draft.ts              redraftAiFeedback
│   │   ├── live-sessions.ts         scheduleLiveSession + notify
│   │   ├── org.ts                   startStripeOnboarding
│   │   ├── student-activity.ts      complete/attend/checkin
│   │   └── submissions.ts           submitAssignment
│   │
│   ├── activity/
│   │   ├── constants.ts             ACTIVITY_POINTS, weekNumberForCohort
│   │   └── record.ts                recordActivity helper
│   │
│   ├── anthropic/
│   │   ├── client.ts
│   │   └── feedback-prompt.ts       Three-section prompt
│   │
│   ├── resend/client.ts             Resend SDK + FROM_ADDRESS
│   │
│   ├── stripe/
│   │   ├── client.ts                SDK + PLATFORM_FEE_BPS
│   │   └── connect.ts               Connect helpers
│   │
│   ├── supabase/
│   │   ├── server.ts                Server component client
│   │   ├── client.ts                Browser client
│   │   ├── admin.ts                 Service-role (server-only)
│   │   └── middleware.ts            Edge middleware client
│   │
│   └── zoom/client.ts               S2S OAuth + createMeeting
│
└── types/
    ├── database.ts                  Generated Supabase types
    └── leaderboard.ts               Shared LeaderboardEntry type

supabase/migrations/                 M1-M6 + bonus
vercel.json                          Cron schedules
```

## Key design decisions

- **Route groups for auth scope.** `(authed)`, `(creator)`, `(student)`, and `(public)` segment-level grouping makes the auth requirements visible in the file tree. Middleware checks role per group rather than per page.
- **Stripe Connect Standard, not Express.** Creators own their Stripe accounts; the platform doesn't need custom UX over Stripe.
- **Three upload routes, not one.** Covers and avatars are public (use `getPublicUrl`); submissions are private (use `createSignedUrl`). Separate route files prevent privacy bugs from a single unified handler.
- **AI drafts run fire-and-forget** after submission — student's submit returns instantly, Claude works in the background. If Claude fails, the instructor sees "no draft yet" and can click Generate.
- **Zoom Server-to-Server OAuth, not per-creator OAuth.** One platform Zoom account hosts all meetings; simpler for v1.
- **Activity tracking in a separate gamification log** rather than denormalising into existing tables. Keeps the leaderboard query cheap.
- **Realtime leaderboard via Supabase `postgres_changes`** — server-rendered initial state for instant first paint, then live updates as new `activity_events` rows arrive.
- **`week_number` integer column** rather than `week_start` date — each cohort tracks weeks relative to its own start, matching the drip-day pattern. Means "week 3" represents different calendar weeks for different cohorts.
- **Redirect-after-approve** in the submission review flow. After clicking Approve, the creator is auto-navigated to the submissions list rather than left on a now-stale page.
- **Shared types in `src/types/`**, not in page files. Bracketed paths in App Router (`[cohort_id]`) confuse TypeScript module resolution; neutral type files import cleanly.

## v2 priorities

- Verify a Resend domain for production-quality email delivery.
- Markdown rendering for student-submitted content.
- Mobile hamburger nav.
- Automated Zoom attendance via webhooks (replaces self-reported "I attended").
- Per-creator activity dashboard.
- Re-sign signed URLs on demand for long-term submission file access (currently 1hr expiry stored as-is).