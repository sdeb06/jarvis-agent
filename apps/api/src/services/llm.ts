import {
  AgentIntentOutputSchema,
  type AgentIntentOutput,
} from "@jarvis/shared";
import type { Env } from "../env";
import type { CalendarEvent } from "./google";
import {
  addDaysToYmd,
  formatDateInTimezone,
  formatOffsetIso,
  localDateTimeToUtcMs,
} from "../utils/time";

export interface BusyInterval {
  startMs: number;
  endMs: number;
  title?: string;
}

export interface ConflictFreeSlotResult {
  startIso: string;
  endIso: string;
  adjusted: boolean;
}

const STEP_MS = 15 * 60_000;
const WORK_START_HOUR = 8;
const WORK_END_HOUR = 22;

function hasOverlap(
  startMs: number,
  endMs: number,
  busyIntervals: BusyInterval[],
): BusyInterval | undefined {
  return busyIntervals.find(
    (busy) => startMs < busy.endMs && endMs > busy.startMs,
  );
}

export function resolveConflictFreeSlot(
  requestedStartIso: string | null,
  durationMins: number,
  busyIntervals: BusyInterval[],
  timezone: string,
  scheduledDate: string,
): ConflictFreeSlotResult {
  const durationMs = Math.max(5, durationMins) * 60_000;
  const sortedBusy = [...busyIntervals].sort((a, b) => a.startMs - b.startMs);

  const dayStartMs = localDateTimeToUtcMs(
    scheduledDate,
    WORK_START_HOUR,
    0,
    timezone,
  );
  const dayEndMs = localDateTimeToUtcMs(
    scheduledDate,
    WORK_END_HOUR,
    0,
    timezone,
  );

  const parsedStartMs = requestedStartIso ? Date.parse(requestedStartIso) : NaN;
  const initialCandidate = Number.isNaN(parsedStartMs)
    ? localDateTimeToUtcMs(scheduledDate, 9, 0, timezone)
    : parsedStartMs;

  if (!Number.isNaN(parsedStartMs)) {
    const conflict = hasOverlap(
      initialCandidate,
      initialCandidate + durationMs,
      sortedBusy,
    );
    if (!conflict) {
      return {
        startIso: formatOffsetIso(initialCandidate, timezone),
        endIso: formatOffsetIso(initialCandidate + durationMs, timezone),
        adjusted: false,
      };
    }
  }

  let cursor = Math.max(initialCandidate, dayStartMs);
  while (cursor + durationMs <= dayEndMs) {
    const conflict = hasOverlap(cursor, cursor + durationMs, sortedBusy);
    if (!conflict) {
      return {
        startIso: formatOffsetIso(cursor, timezone),
        endIso: formatOffsetIso(cursor + durationMs, timezone),
        adjusted: true,
      };
    }
    const nextStep = Math.ceil(conflict.endMs / STEP_MS) * STEP_MS;
    cursor = Math.max(nextStep, cursor + STEP_MS);
  }

  const fallbackStart = Number.isNaN(parsedStartMs)
    ? dayStartMs
    : parsedStartMs;
  return {
    startIso: formatOffsetIso(fallbackStart, timezone),
    endIso: formatOffsetIso(fallbackStart + durationMs, timezone),
    adjusted: false,
  };
}

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    tasks_to_create: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          notes: { type: "STRING", nullable: true },
          priority: { type: "STRING", enum: ["low", "medium", "high"] },
          scheduled_date: { type: "STRING" },
          start_time: { type: "STRING", nullable: true },
          duration_mins: { type: "INTEGER" },
          due_at: { type: "STRING", nullable: true },
          create_calendar_event: { type: "BOOLEAN" },
        },
        required: [
          "title",
          "priority",
          "scheduled_date",
          "duration_mins",
          "create_calendar_event",
        ],
      },
    },
    reminders_to_sync: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          remind_at: { type: "STRING" },
          notes: { type: "STRING", nullable: true },
        },
        required: ["title", "remind_at"],
      },
    },
    email_drafts: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          to: { type: "STRING" },
          subject: { type: "STRING" },
          body: { type: "STRING" },
        },
        required: ["to", "subject", "body"],
      },
    },
    reply_text: { type: "STRING" },
  },
  required: [
    "tasks_to_create",
    "reminders_to_sync",
    "email_drafts",
    "reply_text",
  ],
};

function buildSystemPrompt(
  timezone: string,
  now: Date,
  existingEvents: CalendarEvent[],
): string {
  const today = formatDateInTimezone(now, timezone);
  const tomorrow = addDaysToYmd(today, 1);
  const nowLocal = formatOffsetIso(now.getTime(), timezone);

  const eventLines =
    existingEvents.length === 0
      ? "None"
      : existingEvents
          .map(
            (ev) =>
              `- ${ev.summary}: ${ev.start} to ${ev.end}${ev.allDay ? " (all-day)" : ""}`,
          )
          .join("\n");

  return [
    "You are Jarvis, a personal AI life manager.",
    `User timezone: ${timezone}`,
    `Current local date/time: ${nowLocal}`,
    `Today (YYYY-MM-DD): ${today}`,
    `Tomorrow (YYYY-MM-DD): ${tomorrow}`,
    "",
    "Existing busy calendar events:",
    eventLines,
    "",
    "Instructions:",
    "1. Extract tasks into `tasks_to_create` with `scheduled_date` as YYYY-MM-DD.",
    "2. If a task requires a specific time slot or time-blocking (e.g., today or tomorrow), assign `start_time` as a full ISO-8601 timestamp with timezone offset that does NOT overlap any existing calendar event, set `duration_mins`, and set `create_calendar_event: true`.",
    "3. For items that should trigger an iPhone notification/Apple Reminder, also add them to `reminders_to_sync` with `remind_at` as ISO-8601.",
    "4. NEVER send emails automatically. Put any email request into `email_drafts` with `to`, `subject`, and `body` for explicit user approval.",
    "5. Provide a concise, natural `reply_text` suitable for Siri speech or desktop UI confirmation.",
    "6. Return strictly valid JSON matching the schema.",
  ].join("\n");
}

async function callGeminiModel(
  env: Env,
  model: string,
  systemPrompt: string,
  userText: string,
): Promise<AgentIntentOutput> {
  if (!env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": env.GEMINI_API_KEY,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: userText }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: GEMINI_RESPONSE_SCHEMA,
      },
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Gemini (${model}) failed (${res.status}): ${errBody}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error(`Gemini (${model}) returned an empty response.`);
  }

  const parsedJson: unknown = JSON.parse(rawText);
  return AgentIntentOutputSchema.parse(parsedJson);
}

export interface ExtractIntentParams {
  env: Env;
  text: string;
  timezone: string;
  now?: Date;
  existingEvents: CalendarEvent[];
}

export async function extractAgentIntent(
  params: ExtractIntentParams,
): Promise<{ intent: AgentIntentOutput; modelUsed: string }> {
  const { env, text, timezone, existingEvents } = params;
  const now = params.now ?? new Date();
  const systemPrompt = buildSystemPrompt(timezone, now, existingEvents);

  const defaultModel = env.GEMINI_DEFAULT_MODEL || "gemini-3.5-flash-lite";
  const fallbackModel = env.GEMINI_FALLBACK_MODEL || "gemini-3.8-flash";

  try {
    const intent = await callGeminiModel(env, defaultModel, systemPrompt, text);
    return { intent, modelUsed: defaultModel };
  } catch (primaryError) {
    if (fallbackModel && fallbackModel !== defaultModel) {
      try {
        const intent = await callGeminiModel(
          env,
          fallbackModel,
          systemPrompt,
          text,
        );
        return { intent, modelUsed: fallbackModel };
      } catch {
        throw primaryError;
      }
    }
    throw primaryError;
  }
}

