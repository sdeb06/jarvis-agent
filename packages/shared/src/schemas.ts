import { z } from "zod";

export const TaskStatusSchema = z.enum(["todo", "done", "cancelled"]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskPrioritySchema = z.enum(["low", "medium", "high"]);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TaskSourceSchema = z.enum(["windows", "iphone"]);
export type TaskSource = z.infer<typeof TaskSourceSchema>;

export const TaskSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(200),
  notes: z.string().nullable().default(null),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().datetime({ offset: true }).nullable().default(null),
  durationMins: z.number().int().positive().default(30),
  dueAt: z.string().datetime({ offset: true }).nullable().default(null),
  appleReminderId: z.string().nullable().default(null),
  googleEventId: z.string().nullable().default(null),
  source: TaskSourceSchema,
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
});
export type Task = z.infer<typeof TaskSchema>;

export const TaskPatchSchema = z
  .object({
    title: z.string().min(1).max(200).optional(),
    notes: z.string().nullable().optional(),
    status: TaskStatusSchema.optional(),
    priority: TaskPrioritySchema.optional(),
    scheduledDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    startTime: z.string().datetime({ offset: true }).nullable().optional(),
    durationMins: z.number().int().min(5).max(480).optional(),
    dueAt: z.string().datetime({ offset: true }).nullable().optional(),
    appleReminderId: z.string().nullable().optional(),
    googleEventId: z.string().nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "At least one field must be provided for update",
  });
export type TaskPatch = z.infer<typeof TaskPatchSchema>;

export const TaskCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().nullable().optional(),
  priority: TaskPrioritySchema.default("medium"),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().datetime({ offset: true }).nullable().optional(),
  durationMins: z.number().int().min(5).max(480).default(30),
  dueAt: z.string().datetime({ offset: true }).nullable().optional(),
  source: TaskSourceSchema.default("windows"),
});
export type TaskCreate = z.infer<typeof TaskCreateSchema>;

export const ScheduleSlotSourceSchema = z.enum(["jarvis", "google_calendar"]);
export type ScheduleSlotSource = z.infer<typeof ScheduleSlotSourceSchema>;

export const ScheduleSlotStatusSchema = z.enum([
  "tentative",
  "confirmed",
  "cancelled",
]);
export type ScheduleSlotStatus = z.infer<typeof ScheduleSlotStatusSchema>;

export const ScheduleSlotSchema = z.object({
  id: z.string().uuid(),
  taskId: z.string().uuid().nullable().default(null),
  title: z.string().min(1).max(200),
  startAt: z.string().datetime({ offset: true }),
  endAt: z.string().datetime({ offset: true }),
  source: ScheduleSlotSourceSchema,
  calendarEventId: z.string().nullable().default(null),
  status: ScheduleSlotStatusSchema,
});
export type ScheduleSlot = z.infer<typeof ScheduleSlotSchema>;

export const PendingActionTypeSchema = z.enum(["send_email", "delete_event"]);
export type PendingActionType = z.infer<typeof PendingActionTypeSchema>;

export const PendingActionStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "executed",
]);
export type PendingActionStatus = z.infer<typeof PendingActionStatusSchema>;

export const SendEmailPayloadSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1).max(300),
  body: z.string().min(1),
});
export type SendEmailPayload = z.infer<typeof SendEmailPayloadSchema>;

export const DeleteEventPayloadSchema = z.object({
  eventId: z.string().min(1),
  title: z.string().optional(),
});
export type DeleteEventPayload = z.infer<typeof DeleteEventPayloadSchema>;

export const PendingActionPayloadSchema = z.union([
  SendEmailPayloadSchema,
  DeleteEventPayloadSchema,
]);
export type PendingActionPayload = z.infer<typeof PendingActionPayloadSchema>;

export const PendingActionSchema = z.object({
  id: z.string().uuid(),
  type: PendingActionTypeSchema,
  payloadJson: PendingActionPayloadSchema,
  status: PendingActionStatusSchema,
  createdAt: z.string().datetime({ offset: true }),
});
export type PendingAction = z.infer<typeof PendingActionSchema>;

export const LlmTaskToCreateSchema = z.object({
  title: z.string().min(1).max(200),
  notes: z.string().nullable().default(null),
  priority: TaskPrioritySchema.default("medium"),
  scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start_time: z.string().nullable().default(null),
  duration_mins: z.number().int().min(5).max(480).default(30),
  due_at: z.string().nullable().default(null),
  create_calendar_event: z.boolean().default(false),
});
export type LlmTaskToCreate = z.infer<typeof LlmTaskToCreateSchema>;

export const LlmReminderToSyncSchema = z.object({
  title: z.string().min(1).max(200),
  remind_at: z.string().min(1),
  notes: z.string().nullable().default(null),
});
export type LlmReminderToSync = z.infer<typeof LlmReminderToSyncSchema>;

export const LlmEmailDraftSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1).max(300),
  body: z.string().min(1),
});
export type LlmEmailDraft = z.infer<typeof LlmEmailDraftSchema>;

export const AgentIntentOutputSchema = z.object({
  tasks_to_create: z.array(LlmTaskToCreateSchema).default([]),
  reminders_to_sync: z.array(LlmReminderToSyncSchema).default([]),
  email_drafts: z.array(LlmEmailDraftSchema).default([]),
  reply_text: z.string().min(1),
});
export type AgentIntentOutput = z.infer<typeof AgentIntentOutputSchema>;

export const AgentCommandRequestSchema = z.object({
  text: z.string().trim().min(1),
  source: TaskSourceSchema.default("windows"),
  timezone: z.string().min(1).optional(),
});
export type AgentCommandRequest = z.infer<typeof AgentCommandRequestSchema>;

export const AgentLogEntrySchema = z.object({
  id: z.string().uuid(),
  inputText: z.string(),
  parsedIntentJson: AgentIntentOutputSchema,
  responseText: z.string(),
  createdAt: z.string().datetime({ offset: true }),
});
export type AgentLogEntry = z.infer<typeof AgentLogEntrySchema>;

export const AgentResponseSchema = z.object({
  reply: z.string(),
  modelUsed: z.string(),
  intent: AgentIntentOutputSchema,
  warnings: z.array(z.string()).default([]),
});
export type AgentResponse = z.infer<typeof AgentResponseSchema>;

export const IosIngestInputTypeSchema = z.enum([
  "text",
  "voice_transcript",
  "voice_audio",
  "shortcut_context",
]);
export type IosIngestInputType = z.infer<typeof IosIngestInputTypeSchema>;

export const IosIngestPayloadSchema = z.object({
  inputType: IosIngestInputTypeSchema,
  text: z.string().min(1).optional(),
  audioBase64: z.string().min(1).optional(),
  audioMimeType: z.string().min(1).optional(),
  capturedAt: z.string().datetime({ offset: true }),
  timezone: z.string().min(1),
  deviceLabel: z.string().min(1).default("iPhone"),
  metadata: z.record(z.string(), z.unknown()).default({}),
});
export type IosIngestPayload = z.infer<typeof IosIngestPayloadSchema>;

export const IosSyncPayloadSchema = z.object({
  syncedAt: z.string().datetime({ offset: true }),
  tasks: z.array(TaskSchema),
  scheduleSlots: z.array(ScheduleSlotSchema),
  pendingActions: z.array(PendingActionSchema),
});
export type IosSyncPayload = z.infer<typeof IosSyncPayloadSchema>;

export const IosReminderItemSchema = z.object({
  task_id: z.string().uuid(),
  title: z.string(),
  due_iso: z.string(),
  notes: z.string(),
});
export type IosReminderItem = z.infer<typeof IosReminderItemSchema>;

export const IosShortcutIngestRequestSchema = z.object({
  transcript: z.string().trim().min(1),
  local_time: z.string().trim().min(1),
});
export type IosShortcutIngestRequest = z.infer<
  typeof IosShortcutIngestRequestSchema
>;

export const IosShortcutSyncRequestSchema = z.object({
  completed_task_ids: z.array(z.string().uuid()).default([]),
});
export type IosShortcutSyncRequest = z.infer<
  typeof IosShortcutSyncRequestSchema
>;

export const IosShortcutAckRequestSchema = z.object({
  synced: z
    .array(
      z.object({
        task_id: z.string().uuid(),
        apple_reminder_id: z.string().trim().min(1),
      }),
    )
    .default([]),
});
export type IosShortcutAckRequest = z.infer<typeof IosShortcutAckRequestSchema>;
