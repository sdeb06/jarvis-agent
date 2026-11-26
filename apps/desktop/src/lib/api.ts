import type {
  AgentLogEntry,
  PendingAction,
  SendEmailPayload,
  Task,
  TaskCreate,
  TaskPatch,
} from "@jarvis/shared";
import type { JarvisSettings } from "./settings";

export interface TasksResponse {
  ok: boolean;
  date: string;
  timeline: Task[];
  checklist: Task[];
  all: Task[];
}

export interface AgentCommandResult {
  ok: boolean;
  modelUsed: string;
  reply_text: string;
  tasks: Task[];
  reminders_to_sync: Array<{
    title: string;
    remind_at: string;
    notes: string | null;
  }>;
  pending_actions: PendingAction[];
  warnings: string[];
  transcript?: string;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function createJarvisClient(settings: JarvisSettings) {
  const baseUrl = settings.apiBaseUrl.replace(/\/+$/, "");

  async function request<T>(
    path: string,
    init: RequestInit = {},
    skipAuth = false,
  ): Promise<T> {
    const headers = new Headers(init.headers);
    if (!skipAuth && settings.apiKey) {
      headers.set("Authorization", `Bearer ${settings.apiKey}`);
    }

    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers,
      });
    } catch {
      throw new ApiError(
        `Cannot reach Jarvis API at ${baseUrl}. Check API_BASE_URL in Settings.`,
        0,
      );
    }

    const contentType = res.headers.get("Content-Type") ?? "";
    const isJson = contentType.includes("application/json");
    const body = isJson ? ((await res.json()) as Record<string, unknown>) : null;

    if (!res.ok) {
      if (res.status === 401) {
        throw new ApiError(
          "Unauthorized (401) — verify JARVIS_API_KEY in Settings.",
          401,
        );
      }
      const message =
        (body && typeof body.error === "string" ? body.error : null) ??
        `Request failed with status ${res.status}`;
      throw new ApiError(message, res.status);
    }

    return body as T;
  }

  return {
    healthCheck() {
      return request<{
        ok: boolean;
        service: string;
        environment: string;
        timezone?: string;
      }>("/api/health", {}, true);
    },

    getTasks(date: string) {
      return request<TasksResponse>(
        `/api/tasks?date=${encodeURIComponent(date)}`,
      );
    },

    createTask(input: TaskCreate) {
      return request<{ ok: boolean; task: Task }>("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
    },

    patchTask(id: string, patch: TaskPatch) {
      return request<{ ok: boolean; task: Task }>(
        `/api/tasks/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
      );
    },

    deleteTask(id: string) {
      return request<{ ok: boolean; deletedId: string }>(
        `/api/tasks/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
    },

    sendCommand(text: string) {
      return request<AgentCommandResult>("/api/agent/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          source: "windows",
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
    },

    sendVoice(audio: Blob, filename: string) {
      const form = new FormData();
      form.append("audio", audio, filename);
      form.append("source", "windows");
      form.append(
        "timezone",
        Intl.DateTimeFormat().resolvedOptions().timeZone,
      );
      return request<AgentCommandResult>("/api/agent/voice", {
        method: "POST",
        body: form,
      });
    },

    getPendingActions() {
      return request<{ ok: boolean; actions: PendingAction[] }>(
        "/api/actions/pending",
      );
    },

    approveAction(id: string, editedEmail?: SendEmailPayload) {
      return request<{
        ok: boolean;
        action: PendingAction;
        result: Record<string, unknown>;
      }>(`/api/actions/${encodeURIComponent(id)}/approve`, {
        method: "POST",
        ...(editedEmail
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(editedEmail),
            }
          : {}),
      });
    },

    rejectAction(id: string) {
      return request<{ ok: boolean; action: PendingAction }>(
        `/api/actions/${encodeURIComponent(id)}/reject`,
        { method: "POST" },
      );
    },

    getAgentLogs() {
      return request<{ ok: boolean; logs: AgentLogEntry[] }>(
        "/api/agent/logs",
      );
    },
  };
}

