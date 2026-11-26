import type { Env } from "../env";

export interface TranscriptionResult {
  text: string;
  modelUsed: string;
}

async function callGroqWhisper(
  env: Env,
  audioBlob: Blob,
  filename: string,
  model: string,
): Promise<string> {
  if (!env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is not configured.");
  }

  const form = new FormData();
  form.append("file", audioBlob, filename);
  form.append("model", model);
  form.append("response_format", "json");

  const res = await fetch(
    "https://api.groq.com/openai/v1/audio/transcriptions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
      },
      body: form,
    },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Groq Whisper (${model}) failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { text?: string };
  const text = data.text?.trim();
  if (!text) {
    throw new Error(`Groq Whisper (${model}) returned an empty transcript.`);
  }

  return text;
}

export async function transcribeAudio(
  env: Env,
  audioBlob: Blob,
  filename = "voice.m4a",
): Promise<TranscriptionResult> {
  const primaryModel = env.GROQ_WHISPER_MODEL || "whisper-large-v3-turbo";
  const fallbackModel =
    primaryModel === "whisper-large-v3"
      ? "whisper-large-v3-turbo"
      : "whisper-large-v3";

  try {
    const text = await callGroqWhisper(env, audioBlob, filename, primaryModel);
    return { text, modelUsed: primaryModel };
  } catch (primaryErr) {
    try {
      const text = await callGroqWhisper(
        env,
        audioBlob,
        filename,
        fallbackModel,
      );
      return { text, modelUsed: fallbackModel };
    } catch {
      throw primaryErr;
    }
  }
}

