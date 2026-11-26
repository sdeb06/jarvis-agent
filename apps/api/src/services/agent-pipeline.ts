import { inArray } from "drizzle-orm";
import type { TaskSource } from "@jarvis/shared";
import type { JarvisDb } from "../db";
import {
  agentLogs,
  pendingActions,
  tasks,
  type PendingActionRow,
  type TaskRow,
} from "../db/schema";
import type { Env } from "../env";
import {
  createCalendarEvent,
  hasGoogleCredentials,
  listCalendarEvents,
  type CalendarEvent,
} from "./google";
import {
  extractAgentIntent,
  resolveConflictFreeSlot,
  type BusyInterval,
} from "./llm";
import { addDaysToYmd, formatDateInTimezone } from "../utils/time";

export interface AgentCommandInput {
  env: Env;
  db: JarvisDb;
  text: string;
  source: TaskSource;
  timezone?: string;
  now?: Date;
}

export interface AgentCommandResult {
  ok: true;
  modelUsed: string;
  reply_text: string;
  tasks: TaskRow[];
  reminders_to_sync: Array<{
    title: string;
    remind_at: string;
    notes: string | null;
  }>;
  pending_actions: PendingActionRow[];
  warnings: string[];
}

export async function executeAgentCommand(
  input: AgentCommandInput,
): Promise<AgentCommandResult> {
  const { env, db, text, source } = input;
  const now = input.now ?? new Date();
  const timezone = input.timezone || env.USER_TIMEZONE || "Asia/Kolkata";
  const today = formatDateInTimezone(now, timezone);
  const tomorrow = addDaysToYmd(today, 1);
  const warnings: string[] = [];

  let existingEvents: CalendarEvent[] = [];
  if (hasGoogleCredentials(env)) {
    try {
      const [todayEvents, tomorrowEvents] = await Promise.all([
        listCalendarEvents(env, today, timezone),
        listCalendarEvents(env, tomorrow, timezone),
      ]);
      existingEvents = [...todayEvents, ...tomorrowEvents];
    } catch (err) {
      warnings.push(
        `Could not load Google Calendar events: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  } else {
    warnings.push(
      "Google Calendar credentials not configured; skipped calendar sync.",
    );
  }

  const existingDbTasks = await db
    .select()
    .from(tasks)
    .where(inArray(tasks.scheduledDate, [today, tomorrow]));

  const busyByDate = new Map<string, BusyInterval[]>();
  const addBusy = (ymd: string, interval: BusyInterval) => {
    const list = busyByDate.get(ymd) ?? [];
    list.push(interval);
    busyByDate.set(ymd, list);
  };

  for (const ev of existingEvents) {
    if (ev.allDay) continue;
    const startMs = Date.parse(ev.start);
    const endMs = Date.parse(ev.end);
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
      const ymd = formatDateInTimezone(new Date(startMs), timezone);
      addBusy(ymd, { startMs, endMs, title: ev.summary });
    }
  }

  for (const t of existingDbTasks) {
    if (!t.startTime || t.status === "cancelled") continue;
    const startMs = Date.parse(t.startTime);
    if (!Number.isNaN(startMs)) {
      addBusy(t.scheduledDate, {
        startMs,
        endMs: startMs + t.durationMins * 60_000,
        title: t.title,
      });
    }
  }

  const { intent, modelUsed } = await extractAgentIntent({
    env,
    text,
    timezone,
    now,
    existingEvents,
  });

  const createdTasks: TaskRow[] = [];
  for (const item of intent.tasks_to_create) {
    let finalStartTime: string | null = null;
    let googleEventId: string | null = null;

    if (item.start_time || item.create_calendar_event) {
      const dayBusy = busyByDate.get(item.scheduled_date) ?? [];
      const slot = resolveConflictFreeSlot(
        item.start_time,
        item.duration_mins,
        dayBusy,
        timezone,
        item.scheduled_date,
      );
      finalStartTime = slot.startIso;

      addBusy(item.scheduled_date, {
        startMs: Date.parse(slot.startIso),
        endMs: Date.parse(slot.endIso),
        title: item.title,
      });

      if (slot.adjusted) {
        warnings.push(
          `Adjusted "${item.title}" to ${slot.startIso} to avoid calendar conflict.`,
        );
      }

      if (item.create_calendar_event && hasGoogleCredentials(env)) {
        try {
          const createdEvent = await createCalendarEvent(env, {
            title: item.title,
            startTime: finalStartTime,
            durationMins: item.duration_mins,
            description: item.notes,
            timezone,
          });
          googleEventId = createdEvent.id;
        } catch (err) {
          warnings.push(
            `Failed to create Google Calendar event for "${item.title}": ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    const [inserted] = await db
      .insert(tasks)
      .values({
        title: item.title,
        notes: item.notes ?? null,
        status: "todo",
        priority: item.priority,
        scheduledDate: item.scheduled_date,
        startTime: finalStartTime,
        durationMins: item.duration_mins,
        dueAt: item.due_at ?? null,
        googleEventId,
        source,
      })
      .returning();

    if (inserted) {
      createdTasks.push(inserted);
    }
  }

  // Email drafts MUST NEVER be sent automatically; queue them in pending_actions.
  const createdPendingActions: PendingActionRow[] = [];
  for (const draft of intent.email_drafts) {
    const [queued] = await db
      .insert(pendingActions)
      .values({
        type: "send_email",
        payloadJson: {
          to: draft.to,
          subject: draft.subject,
          body: draft.body,
        },
        status: "pending",
      })
      .returning();

    if (queued) {
      createdPendingActions.push(queued);
    }
  }

  await db.insert(agentLogs).values({
    inputText: text,
    parsedIntentJson: intent,
    responseText: intent.reply_text,
  });

  return {
    ok: true,
    modelUsed,
    reply_text: intent.reply_text,
    tasks: createdTasks,
    reminders_to_sync: intent.reminders_to_sync,
    pending_actions: createdPendingActions,
    warnings,
  };
}
