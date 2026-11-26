import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { TaskCreateSchema, TaskPatchSchema } from "@jarvis/shared";
import { tasks, type TaskRow } from "../db/schema";
import type { AppEnv } from "../types";
import { formatDateInTimezone } from "../utils/time";

const YmdSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const UuidSchema = z.string().uuid();

const PRIORITY_RANK: Record<string, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export const taskRoutes = new Hono<AppEnv>();

taskRoutes.get("/", async (c) => {
  const timezone = c.env.USER_TIMEZONE || "Asia/Kolkata";
  const dateParam = c.req.query("date");
  const targetDate = dateParam ?? formatDateInTimezone(new Date(), timezone);

  if (!YmdSchema.safeParse(targetDate).success) {
    return c.json({ error: "Invalid date format; expected YYYY-MM-DD" }, 400);
  }

  const db = c.get("db");
  const rows = await db
    .select()
    .from(tasks)
    .where(eq(tasks.scheduledDate, targetDate))
    .orderBy(asc(tasks.startTime), asc(tasks.createdAt));

  const timeline: TaskRow[] = [];
  const checklist: TaskRow[] = [];

  for (const row of rows) {
    if (row.startTime) {
      timeline.push(row);
    } else {
      checklist.push(row);
    }
  }

  timeline.sort(
    (a, b) => Date.parse(a.startTime ?? "") - Date.parse(b.startTime ?? ""),
  );

  checklist.sort((a, b) => {
    const rankDiff =
      (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
    if (rankDiff !== 0) return rankDiff;
    return Date.parse(a.createdAt) - Date.parse(b.createdAt);
  });

  return c.json({
    ok: true,
    date: targetDate,
    timeline,
    checklist,
    all: rows,
  });
});

taskRoutes.post("/", async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = TaskCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      { error: "Validation failed", issues: parsed.error.issues },
      400,
    );
  }

  const db = c.get("db");
  const data = parsed.data;
  const [created] = await db
    .insert(tasks)
    .values({
      title: data.title,
      notes: data.notes ?? null,
      status: "todo",
      priority: data.priority,
      scheduledDate: data.scheduledDate,
      startTime: data.startTime ?? null,
      durationMins: data.durationMins,
      dueAt: data.dueAt ?? null,
      source: data.source,
    })
    .returning();

  return c.json({ ok: true, task: created }, 201);
});

taskRoutes.patch("/:id", async (c) => {
  const id = c.req.param("id");
  if (!UuidSchema.safeParse(id).success) {
    return c.json({ error: "Invalid task ID" }, 400);
  }

  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = TaskPatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      { error: "Validation failed", issues: parsed.error.issues },
      400,
    );
  }

  const db = c.get("db");
  const patch = parsed.data;
  const [updated] = await db
    .update(tasks)
    .set({
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
      ...(patch.scheduledDate !== undefined
        ? { scheduledDate: patch.scheduledDate }
        : {}),
      ...(patch.startTime !== undefined ? { startTime: patch.startTime } : {}),
      ...(patch.durationMins !== undefined
        ? { durationMins: patch.durationMins }
        : {}),
      ...(patch.dueAt !== undefined ? { dueAt: patch.dueAt } : {}),
      ...(patch.appleReminderId !== undefined
        ? { appleReminderId: patch.appleReminderId }
        : {}),
      ...(patch.googleEventId !== undefined
        ? { googleEventId: patch.googleEventId }
        : {}),
      updatedAt: new Date().toISOString(),
    })
    .where(eq(tasks.id, id))
    .returning();

  if (!updated) {
    return c.json({ error: "Task not found" }, 404);
  }

  return c.json({ ok: true, task: updated });
});

taskRoutes.delete("/:id", async (c) => {
  const id = c.req.param("id");
  if (!UuidSchema.safeParse(id).success) {
    return c.json({ error: "Invalid task ID" }, 400);
  }

  const db = c.get("db");
  const [deleted] = await db
    .delete(tasks)
    .where(eq(tasks.id, id))
    .returning();

  if (!deleted) {
    return c.json({ error: "Task not found" }, 404);
  }

  return c.json({ ok: true, deletedId: id });
});

