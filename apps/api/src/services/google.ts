import type { Env } from "../env";
import { getDayBoundsIso } from "../utils/time";

export interface CalendarEvent {
  id: string;
  summary: string;
  start: string;
  end: string;
  allDay: boolean;
}

export interface CreateCalendarEventInput {
  title: string;
  startTime: string;
  durationMins: number;
  description?: string | null;
  timezone: string;
}

export function hasGoogleCredentials(env: Env): boolean {
  return Boolean(
    env.GOOGLE_CLIENT_ID &&
      env.GOOGLE_CLIENT_SECRET &&
      env.GOOGLE_REFRESH_TOKEN,
  );
}

export async function getGoogleAccessToken(env: Env): Promise<string> {
  if (
    !env.GOOGLE_CLIENT_ID ||
    !env.GOOGLE_CLIENT_SECRET ||
    !env.GOOGLE_REFRESH_TOKEN
  ) {
    throw new Error("Google OAuth credentials are not configured.");
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google OAuth token refresh failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("Google OAuth response did not contain access_token.");
  }
  return data.access_token;
}

export async function listCalendarEvents(
  env: Env,
  date: string,
  timezone: string,
): Promise<CalendarEvent[]> {
  const token = await getGoogleAccessToken(env);
  const { timeMin, timeMax } = getDayBoundsIso(date, timezone);

  const url = new URL(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
  );
  url.searchParams.set("timeMin", timeMin);
  url.searchParams.set("timeMax", timeMax);
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("timeZone", timezone);

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Calendar list failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      id?: string;
      summary?: string;
      status?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  };

  const events: CalendarEvent[] = [];
  for (const item of data.items ?? []) {
    if (item.status === "cancelled" || !item.id) continue;
    const start = item.start?.dateTime ?? item.start?.date;
    const end = item.end?.dateTime ?? item.end?.date;
    if (!start || !end) continue;

    events.push({
      id: item.id,
      summary: item.summary ?? "(Untitled Event)",
      start,
      end,
      allDay: Boolean(item.start?.date && !item.start?.dateTime),
    });
  }

  return events;
}

export async function createCalendarEvent(
  env: Env,
  input: CreateCalendarEventInput,
): Promise<{ id: string; htmlLink?: string }> {
  const token = await getGoogleAccessToken(env);
  const startMs = Date.parse(input.startTime);
  if (Number.isNaN(startMs)) {
    throw new Error(`Invalid startTime for calendar event: ${input.startTime}`);
  }
  const endIso = new Date(startMs + input.durationMins * 60_000).toISOString();

  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: input.title,
        description: input.description ?? undefined,
        start: {
          dateTime: new Date(startMs).toISOString(),
          timeZone: input.timezone,
        },
        end: {
          dateTime: endIso,
          timeZone: input.timezone,
        },
      }),
    },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Calendar create failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { id?: string; htmlLink?: string };
  if (!data.id) {
    throw new Error("Google Calendar create response missing event id.");
  }

  return { id: data.id, htmlLink: data.htmlLink };
}

export async function deleteCalendarEvent(
  env: Env,
  eventId: string,
): Promise<void> {
  const token = await getGoogleAccessToken(env);
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`;
  const res = await fetch(url, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok && res.status !== 404 && res.status !== 410) {
    const body = await res.text();
    throw new Error(`Google Calendar delete failed (${res.status}): ${body}`);
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...chunk));
  }
  return btoa(parts.join(""));
}

export function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  return bytesToBase64(bytes)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function encodeRfc2047IfNeeded(value: string): string {
  const clean = value.replace(/[\r\n]+/g, " ").trim();
  const isAscii = /^[\x20-\x7E]*$/.test(clean);
  if (isAscii) return clean;
  const encoded = bytesToBase64(new TextEncoder().encode(clean));
  return `=?UTF-8?B?${encoded}?=`;
}

export function buildRawRfc2822Email(
  to: string,
  subject: string,
  body: string,
): string {
  const safeTo = to.replace(/[\r\n]+/g, "").trim();
  const safeSubject = encodeRfc2047IfNeeded(subject);
  const normalizedBody = body.replace(/\r?\n/g, "\r\n");

  const rfc2822 = [
    `To: ${safeTo}`,
    `Subject: ${safeSubject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "",
    normalizedBody,
  ].join("\r\n");

  return encodeBase64UrlUtf8(rfc2822);
}

export async function sendGmailMessage(
  env: Env,
  to: string,
  subject: string,
  body: string,
): Promise<{ id: string; threadId?: string }> {
  const token = await getGoogleAccessToken(env);
  const raw = buildRawRfc2822Email(to, subject, body);

  const res = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
    },
  );

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Gmail send failed (${res.status}): ${errBody}`);
  }

  const data = (await res.json()) as { id?: string; threadId?: string };
  if (!data.id) {
    throw new Error("Gmail send response missing message id.");
  }

  return { id: data.id, threadId: data.threadId };
}

