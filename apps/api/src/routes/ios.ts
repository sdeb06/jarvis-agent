import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import {
  IosShortcutAckRequestSchema,
  IosShortcutIngestRequestSchema,
  IosShortcutSyncRequestSchema,
  type IosReminderItem,
} from "@jarvis/shared";
import { tasks, type TaskRow } from "../db/schema";
import { executeAgentCommand } from "../services/agent-pipeline";
import type { AppEnv } from "../types";
import { formatDateInTimezone } from "../utils/time";

export const iosRoutes = new Hono<AppEnv>();

function toFlatReminder(
  task: TaskRow,
  overrideTitle?: string,
  overrideDueIso?: string,
  overrideNotes?: string | null,
): IosReminderItem {
  return {
    task_id: task.id,
    title: overrideTitle ?? task.title,
    due_iso: overrideDueIso ?? task.startTime ?? task.dueAt ?? "",
    notes: overrideNotes ?? task.notes ?? "",
  };
}

iosRoutes.post("/ingest", async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = IosShortcutIngestRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      { error: "Validation failed", issues: parsed.error.issues },
      400,
    );
  }

  const parsedTimeMs = Date.parse(parsed.data.local_time);
  const now = Number.isNaN(parsedTimeMs) ? new Date() : new Date(parsedTimeMs);
  const timezone = c.env.USER_TIMEZONE || "Asia/Kolkata";
  const db = c.get("db");

  const result = await executeAgentCommand({
    env: c.env,
    db,
    text: parsed.data.transcript,
    source: "iphone",
    timezone,
    now,
  });

  const usedTaskIds = new Set<string>();
  const remindersToCreate: IosReminderItem[] = [];

  for (const rem of result.reminders_to_sync) {
    const normalizedTitle = rem.title.trim().toLowerCase();
    const matched = result.tasks.find(
      (t) =>
        !usedTaskIds.has(t.id) &&
        t.title.trim().toLowerCase() === normalizedTitle,
    );

    if (matched) {
      usedTaskIds.add(matched.id);
      remindersToCreate.push(
        toFlatReminder(
          matched,
          rem.title,
          rem.remind_at || matched.startTime || matched.dueAt || "",
          rem.notes ?? matched.notes ?? "",
        ),
      );
      continue;
    }

    const remMs = Date.parse(rem.remind_at);
    const scheduledDate = Number.isNaN(remMs)
      ? formatDateInTimezone(now, timezone)
      : formatDateInTimezone(new Date(remMs), timezone);
    const dueAt = Number.isNaN(remMs) ? null : new Date(remMs).toISOString();

    const [inserted] = await db
      .insert(tasks)
      .values({
        title: rem.title,
        notes: rem.notes ?? null,
        status: "todo",
        priority: "medium",
        scheduledDate,
        dueAt,
        source: "iphone",
      })
      .returning();

    if (inserted) {
      usedTaskIds.add(inserted.id);
      remindersToCreate.push(
        toFlatReminder(
          inserted,
          rem.title,
          rem.remind_at || dueAt || "",
          rem.notes ?? "",
        ),
      );
    }
  }

  return c.json({
    spoken_reply: result.reply_text,
    reminders_to_create: remindersToCreate,
  });
});

iosRoutes.post("/sync", async (c) => {
  const rawText = await c.req.text();
  let rawBody: unknown = {};
  if (rawText.trim().length > 0) {
    try {
      rawBody = JSON.parse(rawText);
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }
  }

  const parsed = IosShortcutSyncRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      { error: "Validation failed", issues: parsed.error.issues },
      400,
    );
  }

  const db = c.get("db");
  if (parsed.data.completed_task_ids.length > 0) {
    await db
      .update(tasks)
      .set({
        status: "done",
        updatedAt: new Date().toISOString(),
      })
      .where(inArray(tasks.id, parsed.data.completed_task_ids));
  }

  const unsyncedWindowsTasks = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.source, "windows"),
        eq(tasks.status, "todo"),
        isNull(tasks.appleReminderId),
      ),
    )
    .orderBy(asc(tasks.startTime), asc(tasks.createdAt));

  const newReminders: IosReminderItem[] = unsyncedWindowsTasks.map((task) =>
    toFlatReminder(task),
  );

  return c.json({ new_reminders: newReminders });
});

iosRoutes.post("/ack", async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = IosShortcutAckRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      { error: "Validation failed", issues: parsed.error.issues },
      400,
    );
  }

  const db = c.get("db");
  const nowIso = new Date().toISOString();
  let acknowledgedCount = 0;

  for (const item of parsed.data.synced) {
    const updated = await db
      .update(tasks)
      .set({
        appleReminderId: item.apple_reminder_id,
        updatedAt: nowIso,
      })
      .where(eq(tasks.id, item.task_id))
      .returning();

    if (updated.length > 0) {
      acknowledgedCount += updated.length;
    }
  }

  return c.json({
    ok: true,
    acknowledged_count: acknowledgedCount,
  });
});

