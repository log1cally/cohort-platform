/**
 * Zoom Server-to-Server (S2S) OAuth client.
 *
 * S2S is the simpler of Zoom's auth models: your platform has one Zoom
 * account, you mint your own access tokens server-side, meetings are
 * hosted on a designated user inside that account (or any user you have
 * the right scopes for).
 *
 * Required env vars:
 *   ZOOM_ACCOUNT_ID
 *   ZOOM_CLIENT_ID
 *   ZOOM_CLIENT_SECRET
 *   ZOOM_HOST_USER_ID  — the Zoom user id (or email) that hosts meetings.
 *                        For S2S, "me" works if your app is configured to
 *                        host on the account's owner; otherwise pass a
 *                        specific user id from your Zoom Workspace.
 *
 * Required app scopes (configure in Zoom Marketplace → your S2S app →
 * Scopes):
 *   meeting:write:admin
 *   user:read:admin   (optional — needed only if you list/lookup users)
 */

const TOKEN_URL = 'https://zoom.us/oauth/token';
const API_BASE = 'https://api.zoom.us/v2';

type CachedToken = { token: string; expiresAt: number };
let cached: CachedToken | null = null;

function envOrThrow(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} not configured`);
  return v;
}

/**
 * Get a Zoom access token. S2S tokens expire after 1 hour; we cache one
 * in memory and refresh with a 60s safety margin.
 */
async function getAccessToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const accountId = envOrThrow('ZOOM_ACCOUNT_ID');
  const clientId = envOrThrow('ZOOM_CLIENT_ID');
  const clientSecret = envOrThrow('ZOOM_CLIENT_SECRET');

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const res = await fetch(
    `${TOKEN_URL}?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`,
    {
      method: 'POST',
      headers: {
        authorization: `Basic ${basic}`,
        accept: 'application/json',
      },
    },
  );

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Zoom token request failed (${res.status}): ${text}`);
  }

  const json = (await res.json()) as {
    access_token: string;
    expires_in: number;
    token_type: string;
  };

  cached = {
    token: json.access_token,
    expiresAt: Date.now() + json.expires_in * 1000,
  };
  return cached.token;
}

export type ZoomMeeting = {
  id: number | string;
  join_url: string;
  start_url: string;
  start_time: string;
  duration: number;
  topic: string;
};

/**
 * Create a scheduled Zoom meeting. Returns the meeting id, join URL
 * (students/instructor click this), and start URL (instructor-only —
 * starts the meeting without a Zoom login).
 *
 * Zoom's API uses these fields:
 *   topic        — meeting title
 *   type=2       — scheduled meeting (not instant, not recurring)
 *   start_time   — ISO 8601 UTC, e.g. 2026-06-01T14:00:00Z
 *   duration     — minutes
 *   timezone     — optional; UTC is fine
 *   agenda       — long description
 *   settings     — host_video, participant_video, waiting_room, etc.
 */
export async function createMeeting(params: {
  topic: string;
  startTimeIso: string;
  durationMin: number;
  agenda?: string;
}): Promise<ZoomMeeting> {
  const token = await getAccessToken();
  const hostUserId = process.env.ZOOM_HOST_USER_ID || 'me';

  const res = await fetch(
    `${API_BASE}/users/${encodeURIComponent(hostUserId)}/meetings`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        topic: params.topic,
        type: 2,
        start_time: params.startTimeIso,
        duration: params.durationMin,
        timezone: 'UTC',
        agenda: params.agenda ?? '',
        settings: {
          host_video: true,
          participant_video: false,
          waiting_room: true,
          join_before_host: false,
          mute_upon_entry: true,
          approval_type: 2, // no registration required
        },
      }),
    },
  );

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Zoom create meeting failed (${res.status}): ${text}`);
  }

  const json = (await res.json()) as ZoomMeeting;
  return json;
}
