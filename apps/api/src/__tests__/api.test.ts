import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../index";
import type { Env } from "../env";
import { createMockDb, type MockDbStore } from "./mock-db";

const baseEnv: Env = {
  ENVIRONMENT: "test",
  USER_TIMEZONE: "Asia/Kolkata",
  GEMINI_DEFAULT_MODEL: "gemini-3.5-flash-lite",
  GEMINI_FALLBACK_MODEL: "gemini-3.8-flash",
  GROQ_WHISPER_MODEL: "whisper-large-v3-turbo",
  JARVIS_API_KEY: "test-jarvis-secret-key",
  DATABASE_URL: "postgresql://mock:mock@localhost:5432/jarvis",
  GEMINI_API_KEY: "test-gemini-key",
  GROQ_API_KEY: "test-groq-key",
  GOOGLE_CLIENT_ID: "test-google-client-id",
  GOOGLE_CLIENT_SECRET: "test-google-client-secret",
  GOOGLE_REFRESH_TOKEN: "test-google-refresh-token",
};

function authHeaders(extra: Record<string, string> = {}) {
  return {
    Authorization: `Bearer ${baseEnv.JARVIS_API_KEY}`,
    ...extra,
  };
}

describe("Jarvis API integration (mocked Neon, Gemini, Groq, Google)", () => {
  let store: MockDbStore;
  let app: ReturnType<typeof createApp>;
  let fetchCalls: Array<{ url: string; method: string; body?: string }>;

  beforeEach(() => {
    const mocked = createMockDb();
    store = mocked.store;
    app = createApp({ getDb: () => mocked.db });
    fetchCalls = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("allows public GET /api/health and protects all other /api/* routes", async () => {
    const health = await app.request("/api/health", {}, baseEnv);
    expect(health.status).toBe(200);

    const tasksNoAuth = await app.request("/api/tasks", {}, baseEnv);
    expect(tasksNoAuth.status).toBe(401);

    const cmdWrongAuth = await app.request(
      "/api/agent/command",
      {
        method: "POST",
        headers: { Authorization: "Bearer wrong-token" },
      },
      baseEnv,
    );
    expect(cmdWrongAuth.status).toBe(401);

    const actionsNoAuth = await app.request("/api/actions/pending", {}, baseEnv);
    expect(actionsNoAuth.status).toBe(401);
  });

  it("handles a multi-task voice dump for tomorrow with conflict-free time-blocking and queues email drafts safely", async () => {
    const createdCalendarPayloads: Array<{
      summary: string;
      start: { dateTime: string };
      end: { dateTime: string };
    }> = [];

    const tomorrowDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(Date.now() + 86_400_000));

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      const bodyStr =
        typeof init?.body === "string" ? init.body : undefined;
      fetchCalls.push({ url, method, body: bodyStr });

      if (url.startsWith("https://api.groq.com/openai/v1/audio/transcriptions")) {
        return new Response(
          JSON.stringify({
            text: "Tomorrow block 1 hour at 10am for deep work, add buy groceries, remind me to call Mom at 7pm, and email Bob about the Q4 deck.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(
          JSON.stringify({ access_token: "mock-google-access-token" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (
        url.startsWith(
          "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        ) &&
        method === "GET"
      ) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: "gcal-existing-standup",
                summary: "Team Standup",
                status: "confirmed",
                start: { dateTime: `${tomorrowDate}T10:00:00+05:30` },
                end: { dateTime: `${tomorrowDate}T11:00:00+05:30` },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (
        url ===
          "https://www.googleapis.com/calendar/v3/calendars/primary/events" &&
        method === "POST"
      ) {
        const payload = JSON.parse(bodyStr ?? "{}") as {
          summary: string;
          start: { dateTime: string };
          end: { dateTime: string };
        };
        createdCalendarPayloads.push(payload);
        return new Response(
          JSON.stringify({ id: `gcal-created-${createdCalendarPayloads.length}` }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("generativelanguage.googleapis.com")) {
        const geminiPayload = {
          tasks_to_create: [
            {
              title: "Deep work on architecture",
              notes: "Focus block",
              priority: "high",
              scheduled_date: tomorrowDate,
              start_time: `${tomorrowDate}T10:00:00+05:30`,
              duration_mins: 60,
              due_at: null,
              create_calendar_event: true,
            },
            {
              title: "Buy groceries",
              notes: null,
              priority: "medium",
              scheduled_date: tomorrowDate,
              start_time: null,
              duration_mins: 30,
              due_at: null,
              create_calendar_event: false,
            },
          ],
          reminders_to_sync: [
            {
              title: "Call Mom",
              remind_at: `${tomorrowDate}T19:00:00+05:30`,
              notes: null,
            },
          ],
          email_drafts: [
            {
              to: "bob@example.com",
              subject: "Q4 Deck Follow-up",
              body: "Hi Bob, sharing the latest Q4 deck updates.",
            },
          ],
          reply_text:
            "Scheduled your deep work block after Team Standup, added groceries, queued Mom's reminder, and drafted the email to Bob for approval.",
        };

        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify(geminiPayload) }],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (
        url ===
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
      ) {
        return new Response(JSON.stringify({ id: "gmail-msg-1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      throw new Error(`Unexpected fetch URL in test: ${method} ${url}`);
    });

    const form = new FormData();
    form.append(
      "audio",
      new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/m4a" }),
      "siri-note.m4a",
    );

    const voiceRes = await app.request(
      "/api/agent/voice",
      {
        method: "POST",
        headers: authHeaders(),
        body: form,
      },
      baseEnv,
    );

    expect(voiceRes.status).toBe(200);
    const voiceBody = (await voiceRes.json()) as {
      ok: boolean;
      transcript: string;
      reply_text: string;
      tasks: Array<{ title: string; startTime: string | null; googleEventId: string | null }>;
      reminders_to_sync: Array<{ title: string }>;
      pending_actions: Array<{ id: string; type: string; status: string }>;
      warnings: string[];
    };

    expect(voiceBody.ok).toBe(true);
    expect(voiceBody.transcript).toContain("deep work");
    expect(voiceBody.tasks).toHaveLength(2);
    expect(voiceBody.reminders_to_sync).toHaveLength(1);

    // Conflict-free time-blocking shifted 10:00 -> 11:00+05:30 to avoid Team Standup (10:00-11:00)
    const deepWork = voiceBody.tasks.find(
      (t) => t.title === "Deep work on architecture",
    );
    expect(deepWork?.startTime).toBe(`${tomorrowDate}T11:00:00+05:30`);
    expect(deepWork?.googleEventId).toBe("gcal-created-1");
    expect(createdCalendarPayloads).toHaveLength(1);
    expect(
      Date.parse(createdCalendarPayloads[0]?.start.dateTime ?? ""),
    ).toBe(Date.parse(`${tomorrowDate}T11:00:00+05:30`));

    // Email MUST NOT be sent directly; it MUST be queued in pending_actions
    const gmailCallsBeforeApprove = fetchCalls.filter((c) =>
      c.url.includes("gmail.googleapis.com"),
    );
    expect(gmailCallsBeforeApprove).toHaveLength(0);
    expect(store.pendingActions).toHaveLength(1);
    expect(store.pendingActions[0]?.type).toBe("send_email");
    expect(store.pendingActions[0]?.status).toBe("pending");
    expect(store.agentLogs).toHaveLength(1);

    // Verify GET /api/tasks?date=... splits timeline & checklist
    const listRes = await app.request(
      `/api/tasks?date=${tomorrowDate}`,
      { headers: authHeaders() },
      baseEnv,
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      timeline: Array<{ title: string }>;
      checklist: Array<{ title: string }>;
    };
    expect(listBody.timeline.map((t) => t.title)).toEqual([
      "Deep work on architecture",
    ]);
    expect(listBody.checklist.map((t) => t.title)).toEqual(["Buy groceries"]);

    // Verify GET /api/actions/pending returns queued email
    const pendingRes = await app.request(
      "/api/actions/pending",
      { headers: authHeaders() },
      baseEnv,
    );
    expect(pendingRes.status).toBe(200);
    const pendingBody = (await pendingRes.json()) as {
      actions: Array<{ id: string; status: string }>;
    };
    expect(pendingBody.actions).toHaveLength(1);

    const actionId = pendingBody.actions[0]!.id;

    // Approve pending email -> triggers Gmail send
    const approveRes = await app.request(
      `/api/actions/${actionId}/approve`,
      { method: "POST", headers: authHeaders() },
      baseEnv,
    );
    expect(approveRes.status).toBe(200);
    const approveBody = (await approveRes.json()) as {
      ok: boolean;
      action: { status: string };
      result: { gmailMessageId: string };
    };
    expect(approveBody.ok).toBe(true);
    expect(approveBody.action.status).toBe("executed");
    expect(approveBody.result.gmailMessageId).toBe("gmail-msg-1");

    const gmailCallsAfterApprove = fetchCalls.filter((c) =>
      c.url.includes("gmail.googleapis.com"),
    );
    expect(gmailCallsAfterApprove).toHaveLength(1);

    // Re-approving an already executed action returns 409 Conflict
    const reApprove = await app.request(
      `/api/actions/${actionId}/approve`,
      { method: "POST", headers: authHeaders() },
      baseEnv,
    );
    expect(reApprove.status).toBe(409);
  });

  it("supports rejecting pending emails and updating/deleting tasks", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      fetchCalls.push({ url, method: "POST" });

      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(
          JSON.stringify({ access_token: "mock-google-token" }),
          { status: 200 },
        );
      }
      if (url.includes("calendar/v3")) {
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        tasks_to_create: [
                          {
                            title: "Pay internet bill",
                            notes: null,
                            priority: "medium",
                            scheduled_date: "2026-11-26",
                            start_time: null,
                            duration_mins: 15,
                            due_at: null,
                            create_calendar_event: false,
                          },
                        ],
                        reminders_to_sync: [],
                        email_drafts: [
                          {
                            to: "landlord@example.com",
                            subject: "Rent Receipt",
                            body: "Please send November receipt.",
                          },
                        ],
                        reply_text: "Added bill task and drafted email.",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const cmdRes = await app.request(
      "/api/agent/command",
      {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          text: "Add pay internet bill and email landlord for rent receipt",
          source: "windows",
        }),
      },
      baseEnv,
    );
    expect(cmdRes.status).toBe(200);

    const taskId = store.tasks[0]!.id;
    const actionId = store.pendingActions[0]!.id;

    // Reject email draft -> Gmail is never called
    const rejectRes = await app.request(
      `/api/actions/${actionId}/reject`,
      { method: "POST", headers: authHeaders() },
      baseEnv,
    );
    expect(rejectRes.status).toBe(200);
    expect(store.pendingActions[0]?.status).toBe("rejected");
    expect(
      fetchCalls.filter((c) => c.url.includes("gmail.googleapis.com")),
    ).toHaveLength(0);

    // Patch task
    const patchRes = await app.request(
      `/api/tasks/${taskId}`,
      {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ status: "done", title: "Paid internet bill" }),
      },
      baseEnv,
    );
    expect(patchRes.status).toBe(200);
    expect(store.tasks[0]?.status).toBe("done");
    expect(store.tasks[0]?.title).toBe("Paid internet bill");

    // Delete task
    const delRes = await app.request(
      `/api/tasks/${taskId}`,
      { method: "DELETE", headers: authHeaders() },
      baseEnv,
    );
    expect(delRes.status).toBe(200);
    expect(store.tasks).toHaveLength(0);
  });

  it("supports CORS preflight, inline POST /api/tasks, GET /api/agent/logs, and edited email approval", async () => {
    const preflight = await app.request(
      "/api/tasks",
      {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:1420",
          "Access-Control-Request-Method": "GET",
          "Access-Control-Request-Headers": "Authorization, Content-Type",
        },
      },
      baseEnv,
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const createRes = await app.request(
      "/api/tasks",
      {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          title: "Review Q4 roadmap",
          priority: "high",
          scheduledDate: "2026-11-26",
          source: "windows",
        }),
      },
      baseEnv,
    );
    expect(createRes.status).toBe(201);
    expect(store.tasks).toHaveLength(1);

    // Seed a pending email action and approve with edited To/Subject/Body
    store.pendingActions.push({
      id: "22222222-2222-4222-8222-222222222222",
      type: "send_email",
      payloadJson: {
        to: "old@example.com",
        subject: "Old subject",
        body: "Old body",
      },
      status: "pending",
      createdAt: new Date().toISOString(),
    });

    let sentRawPayload = "";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "tok" }), {
          status: 200,
        });
      }
      if (
        url ===
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
      ) {
        sentRawPayload = typeof init?.body === "string" ? init.body : "";
        return new Response(JSON.stringify({ id: "gmail-edited-1" }), {
          status: 200,
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const approveEdited = await app.request(
      "/api/actions/22222222-2222-4222-8222-222222222222/approve",
      {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          to: "alice@example.com",
          subject: "Updated Subject",
          body: "Updated email body.",
        }),
      },
      baseEnv,
    );
    expect(approveEdited.status).toBe(200);
    expect(sentRawPayload).toContain("raw");
    expect(store.pendingActions[0]?.status).toBe("executed");
    expect(store.pendingActions[0]?.payloadJson).toEqual({
      to: "alice@example.com",
      subject: "Updated Subject",
      body: "Updated email body.",
    });

    const logsRes = await app.request(
      "/api/agent/logs",
      { headers: authHeaders() },
      baseEnv,
    );
    expect(logsRes.status).toBe(200);
    const logsBody = (await logsRes.json()) as { logs: unknown[] };
    expect(Array.isArray(logsBody.logs)).toBe(true);
  });
});

