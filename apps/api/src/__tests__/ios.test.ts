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

describe("Apple Shortcuts /api/ios/* routes", () => {
  let store: MockDbStore;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    const mocked = createMockDb();
    store = mocked.store;
    app = createApp({ getDb: () => mocked.db });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requires Bearer auth on /api/ios/ingest, /api/ios/sync, and /api/ios/ack", async () => {
    for (const path of ["/api/ios/ingest", "/api/ios/sync", "/api/ios/ack"]) {
      const res = await app.request(
        path,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
        baseEnv,
      );
      expect(res.status).toBe(401);
    }
  });

  it("POST /api/ios/ingest returns flat spoken_reply and reminders_to_create while queueing emails", async () => {
    const fetchUrls: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      fetchUrls.push(`${method} ${url}`);

      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(
          JSON.stringify({ access_token: "mock-google-token" }),
          { status: 200 },
        );
      }

      if (
        url.startsWith(
          "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        ) &&
        method === "GET"
      ) {
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }

      if (
        url ===
          "https://www.googleapis.com/calendar/v3/calendars/primary/events" &&
        method === "POST"
      ) {
        return new Response(JSON.stringify({ id: "gcal-ios-1" }), {
          status: 200,
        });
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
                            title: "Call dentist",
                            notes: "Confirm 4pm appointment",
                            priority: "high",
                            scheduled_date: "2026-11-26",
                            start_time: "2026-11-26T16:00:00+05:30",
                            duration_mins: 30,
                            due_at: null,
                            create_calendar_event: true,
                          },
                        ],
                        reminders_to_sync: [
                          {
                            title: "Call dentist",
                            remind_at: "2026-11-26T15:45:00+05:30",
                            notes: "Confirm 4pm appointment",
                          },
                        ],
                        email_drafts: [
                          {
                            to: "clinic@example.com",
                            subject: "Appointment Confirmation",
                            body: "Confirming my 4pm visit.",
                          },
                        ],
                        reply_text:
                          "Scheduled Call dentist at 4 PM and drafted your confirmation email for approval.",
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

      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    const res = await app.request(
      "/api/ios/ingest",
      {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          transcript:
            "Schedule call dentist at 4pm, remind me 15 mins before, and email clinic@example.com to confirm.",
          local_time: "2026-11-26T12:00:00+05:30",
        }),
      },
      baseEnv,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      spoken_reply: string;
      reminders_to_create: Array<{
        task_id: string;
        title: string;
        due_iso: string;
        notes: string;
      }>;
    };

    expect(body.spoken_reply).toContain("Call dentist");
    expect(body.reminders_to_create).toHaveLength(1);
    expect(body.reminders_to_create[0]?.task_id).toBe(store.tasks[0]?.id);
    expect(body.reminders_to_create[0]?.title).toBe("Call dentist");
    expect(body.reminders_to_create[0]?.due_iso).toBe(
      "2026-11-26T15:45:00+05:30",
    );
    expect(body.reminders_to_create[0]?.notes).toBe("Confirm 4pm appointment");

    // Verify email was queued in pending_actions and Gmail send was NEVER called
    expect(store.pendingActions).toHaveLength(1);
    expect(store.pendingActions[0]?.status).toBe("pending");
    expect(fetchUrls.some((u) => u.includes("gmail.googleapis.com"))).toBe(
      false,
    );
  });

  it("POST /api/ios/sync marks completions and /api/ios/ack guarantees idempotency", async () => {
    const nowIso = "2026-11-26T06:00:00.000Z";
    const winUnsyncedA = "11111111-1111-4111-8111-111111111101";
    const winUnsyncedB = "11111111-1111-4111-8111-111111111102";
    const winAlreadySynced = "11111111-1111-4111-8111-111111111103";
    const iphoneTask = "11111111-1111-4111-8111-111111111104";

    store.tasks.push(
      {
        id: winUnsyncedA,
        title: "Submit tax forms",
        notes: null,
        status: "todo",
        priority: "high",
        scheduledDate: "2026-11-26",
        startTime: "2026-11-26T14:00:00+05:30",
        durationMins: 30,
        dueAt: null,
        appleReminderId: null,
        googleEventId: null,
        source: "windows",
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: winUnsyncedB,
        title: "Buy coffee beans",
        notes: "Medium roast",
        status: "todo",
        priority: "medium",
        scheduledDate: "2026-11-26",
        startTime: null,
        durationMins: 15,
        dueAt: null,
        appleReminderId: null,
        googleEventId: null,
        source: "windows",
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: winAlreadySynced,
        title: "Already synced Windows task",
        notes: null,
        status: "todo",
        priority: "low",
        scheduledDate: "2026-11-26",
        startTime: null,
        durationMins: 15,
        dueAt: null,
        appleReminderId: "apple-existing-99",
        googleEventId: null,
        source: "windows",
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: iphoneTask,
        title: "iPhone created task",
        notes: null,
        status: "todo",
        priority: "medium",
        scheduledDate: "2026-11-26",
        startTime: null,
        durationMins: 15,
        dueAt: null,
        appleReminderId: null,
        googleEventId: null,
        source: "iphone",
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    );

    // 1. Sync: mark winUnsyncedA as completed on iPhone, expect only winUnsyncedB in new_reminders
    const syncRes1 = await app.request(
      "/api/ios/sync",
      {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          completed_task_ids: [winUnsyncedA],
        }),
      },
      baseEnv,
    );

    expect(syncRes1.status).toBe(200);
    const syncBody1 = (await syncRes1.json()) as {
      new_reminders: Array<{
        task_id: string;
        title: string;
        due_iso: string;
        notes: string;
      }>;
    };

    expect(store.tasks.find((t) => t.id === winUnsyncedA)?.status).toBe("done");
    expect(syncBody1.new_reminders).toEqual([
      {
        task_id: winUnsyncedB,
        title: "Buy coffee beans",
        due_iso: "",
        notes: "Medium roast",
      },
    ]);

    // 2. Ack winUnsyncedB with Apple Reminder ID
    const ackRes = await app.request(
      "/api/ios/ack",
      {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          synced: [
            {
              task_id: winUnsyncedB,
              apple_reminder_id: "apple-rem-202",
            },
          ],
        }),
      },
      baseEnv,
    );

    expect(ackRes.status).toBe(200);
    const ackBody = (await ackRes.json()) as {
      ok: boolean;
      acknowledged_count: number;
    };
    expect(ackBody.ok).toBe(true);
    expect(ackBody.acknowledged_count).toBe(1);
    expect(
      store.tasks.find((t) => t.id === winUnsyncedB)?.appleReminderId,
    ).toBe("apple-rem-202");

    // 3. Second sync MUST be idempotent and return empty new_reminders
    const syncRes2 = await app.request(
      "/api/ios/sync",
      {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ completed_task_ids: [] }),
      },
      baseEnv,
    );

    expect(syncRes2.status).toBe(200);
    const syncBody2 = (await syncRes2.json()) as {
      new_reminders: unknown[];
    };
    expect(syncBody2.new_reminders).toEqual([]);
  });
});

