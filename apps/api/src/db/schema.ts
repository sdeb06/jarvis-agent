import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { AgentIntentOutput, PendingActionPayload } from "@jarvis/shared";

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    notes: text("notes"),
    status: text("status").notNull().default("todo"),
    priority: text("priority").notNull().default("medium"),
    scheduledDate: text("scheduled_date").notNull(),
    startTime: timestamp("start_time", { withTimezone: true, mode: "string" }),
    durationMins: integer("duration_mins").notNull().default(30),
    dueAt: timestamp("due_at", { withTimezone: true, mode: "string" }),
    appleReminderId: text("apple_reminder_id"),
    googleEventId: text("google_event_id"),
    source: text("source").notNull().default("windows"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("tasks_scheduled_date_idx").on(table.scheduledDate)],
);

export const pendingActions = pgTable("pending_actions", {
  id: uuid("id").defaultRandom().primaryKey(),
  type: text("type").notNull(),
  payloadJson: jsonb("payload_json").$type<PendingActionPayload>().notNull(),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .notNull()
    .defaultNow(),
});

export const agentLogs = pgTable("agent_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  inputText: text("input_text").notNull(),
  parsedIntentJson: jsonb("parsed_intent_json")
    .$type<AgentIntentOutput>()
    .notNull(),
  responseText: text("response_text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .notNull()
    .defaultNow(),
});

export type TaskRow = typeof tasks.$inferSelect;
export type NewTaskRow = typeof tasks.$inferInsert;
export type PendingActionRow = typeof pendingActions.$inferSelect;
export type NewPendingActionRow = typeof pendingActions.$inferInsert;
export type AgentLogRow = typeof agentLogs.$inferSelect;
export type NewAgentLogRow = typeof agentLogs.$inferInsert;
