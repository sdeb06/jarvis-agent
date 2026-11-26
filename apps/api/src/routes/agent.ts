import { desc } from "drizzle-orm";
import { Hono } from "hono";
import { AgentCommandRequestSchema, TaskSourceSchema } from "@jarvis/shared";
import { agentLogs } from "../db/schema";
import { executeAgentCommand } from "../services/agent-pipeline";
import { transcribeAudio } from "../services/transcribe";
import type { AppEnv } from "../types";

export const agentRoutes = new Hono<AppEnv>();

agentRoutes.get("/logs", async (c) => {
  const db = c.get("db");
  const logs = await db
    .select()
    .from(agentLogs)
    .orderBy(desc(agentLogs.createdAt))
    .limit(25);

  return c.json({ ok: true, logs });
});

agentRoutes.post("/command", async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = AgentCommandRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      { error: "Validation failed", issues: parsed.error.issues },
      400,
    );
  }

  const db = c.get("db");
  const result = await executeAgentCommand({
    env: c.env,
    db,
    text: parsed.data.text,
    source: parsed.data.source,
    timezone: parsed.data.timezone,
  });

  return c.json(result);
});

agentRoutes.post("/voice", async (c) => {
  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json({ error: "Invalid multipart form data" }, 400);
  }

  const audioEntry = formData.get("audio") ?? formData.get("file");
  if (!(audioEntry instanceof Blob) || audioEntry.size === 0) {
    return c.json(
      { error: "Missing non-empty 'audio' file in multipart payload" },
      400,
    );
  }

  const sourceRaw = formData.get("source");
  const parsedSource = TaskSourceSchema.safeParse(
    typeof sourceRaw === "string" ? sourceRaw : "iphone",
  );
  const source = parsedSource.success ? parsedSource.data : "iphone";

  const tzRaw = formData.get("timezone");
  const timezone =
    typeof tzRaw === "string" && tzRaw.trim().length > 0
      ? tzRaw.trim()
      : undefined;

  const filename =
    audioEntry instanceof File && audioEntry.name
      ? audioEntry.name
      : "voice.m4a";

  const transcription = await transcribeAudio(c.env, audioEntry, filename);
  const db = c.get("db");

  const result = await executeAgentCommand({
    env: c.env,
    db,
    text: transcription.text,
    source,
    timezone,
  });

  return c.json({
    ...result,
    transcript: transcription.text,
    whisperModel: transcription.modelUsed,
  });
});

