import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  DeleteEventPayloadSchema,
  SendEmailPayloadSchema,
  type SendEmailPayload,
} from "@jarvis/shared";
import { pendingActions } from "../db/schema";
import { deleteCalendarEvent, sendGmailMessage } from "../services/google";
import type { AppEnv } from "../types";

const UuidSchema = z.string().uuid();

export const actionRoutes = new Hono<AppEnv>();

actionRoutes.get("/pending", async (c) => {
  const db = c.get("db");
  const actions = await db
    .select()
    .from(pendingActions)
    .where(eq(pendingActions.status, "pending"))
    .orderBy(asc(pendingActions.createdAt));

  return c.json({ ok: true, actions });
});

actionRoutes.post("/:id/approve", async (c) => {
  const id = c.req.param("id");
  if (!UuidSchema.safeParse(id).success) {
    return c.json({ error: "Invalid action ID" }, 400);
  }

  const db = c.get("db");
  const [existing] = await db
    .select()
    .from(pendingActions)
    .where(eq(pendingActions.id, id));

  if (!existing) {
    return c.json({ error: "Pending action not found" }, 404);
  }

  if (existing.status !== "pending") {
    return c.json(
      { error: `Action already processed with status '${existing.status}'` },
      409,
    );
  }

  let overrideEmailPayload: SendEmailPayload | undefined;
  const rawBodyText = await c.req.text();
  if (rawBodyText.trim().length > 0) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBodyText);
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }

    const parsedEmail = SendEmailPayloadSchema.safeParse(parsedJson);
    if (!parsedEmail.success) {
      return c.json(
        { error: "Validation failed", issues: parsedEmail.error.issues },
        400,
      );
    }
    overrideEmailPayload = parsedEmail.data;
  }

  let executionResult: Record<string, unknown> = {};
  let updatedPayload = existing.payloadJson;

  if (existing.type === "send_email") {
    const payload =
      overrideEmailPayload ?? SendEmailPayloadSchema.parse(existing.payloadJson);
    updatedPayload = payload;
    const gmailRes = await sendGmailMessage(
      c.env,
      payload.to,
      payload.subject,
      payload.body,
    );
    executionResult = { gmailMessageId: gmailRes.id };
  } else if (existing.type === "delete_event") {
    const payload = DeleteEventPayloadSchema.parse(existing.payloadJson);
    await deleteCalendarEvent(c.env, payload.eventId);
    executionResult = { deletedEventId: payload.eventId };
  } else {
    return c.json(
      { error: `Unsupported pending action type: ${existing.type}` },
      400,
    );
  }

  const [updated] = await db
    .update(pendingActions)
    .set({ status: "executed", payloadJson: updatedPayload })
    .where(eq(pendingActions.id, id))
    .returning();

  return c.json({
    ok: true,
    action: updated,
    result: executionResult,
  });
});

actionRoutes.post("/:id/reject", async (c) => {
  const id = c.req.param("id");
  if (!UuidSchema.safeParse(id).success) {
    return c.json({ error: "Invalid action ID" }, 400);
  }

  const db = c.get("db");
  const [existing] = await db
    .select()
    .from(pendingActions)
    .where(eq(pendingActions.id, id));

  if (!existing) {
    return c.json({ error: "Pending action not found" }, 404);
  }

  if (existing.status !== "pending") {
    return c.json(
      { error: `Action already processed with status '${existing.status}'` },
      409,
    );
  }

  const [updated] = await db
    .update(pendingActions)
    .set({ status: "rejected" })
    .where(eq(pendingActions.id, id))
    .returning();

  return c.json({ ok: true, action: updated });
});

