import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AgentLogEntry,
  PendingAction,
  SendEmailPayload,
  Task,
  TaskPriority,
} from "@jarvis/shared";
import { AgentFeed } from "./components/AgentFeed";
import { ApprovalQueue } from "./components/ApprovalQueue";
import { CommandBar, type CommandStatus } from "./components/CommandBar";
import { SettingsModal } from "./components/SettingsModal";
import { TimelineChecklist } from "./components/TimelineChecklist";
import { createJarvisClient } from "./lib/api";
import { VoiceRecorder } from "./lib/audio";
import {
  isTauriRuntime,
  loadSettings,
  saveSettings,
  type JarvisSettings,
} from "./lib/settings";

function getLocalYmd(offsetDays = 0): string {
  const dt = new Date(Date.now() + offsetDays * 86_400_000);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function buildLocalOffsetIso(ymd: string, hhmm: string): string {
  const [yStr, mStr, dStr] = ymd.split("-");
  const [hhStr, mmStr] = hhmm.split(":");
  const dt = new Date(
    Number(yStr),
    Number(mStr) - 1,
    Number(dStr),
    Number(hhStr),
    Number(mmStr),
    0,
  );
  const offsetMins = -dt.getTimezoneOffset();
  const sign = offsetMins >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMins);
  const oh = String(Math.floor(abs / 60)).padStart(2, "0");
  const om = String(abs % 60).padStart(2, "0");
  return `${ymd}T${hhmm}:00${sign}${oh}:${om}`;
}

export function App() {
  const todayDate = getLocalYmd(0);
  const tomorrowDate = getLocalYmd(1);

  const [settings, setSettings] = useState<JarvisSettings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(todayDate);

  const [timeline, setTimeline] = useState<Task[]>([]);
  const [checklist, setChecklist] = useState<Task[]>([]);
  const [pendingActions, setPendingActions] = useState<PendingAction[]>([]);
  const [agentLogs, setAgentLogs] = useState<AgentLogEntry[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);

  const [status, setStatus] = useState<CommandStatus>("idle");
  const [statusDetail, setStatusDetail] = useState<string | null>(null);
  const [lastReply, setLastReply] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const recorderRef = useRef<VoiceRecorder | null>(null);
  const client = useMemo(() => createJarvisClient(settings), [settings]);

  const refreshDashboard = useCallback(
    async (dateToLoad: string) => {
      if (!settings.apiKey) {
        setTimeline([]);
        setChecklist([]);
        setPendingActions([]);
        setAgentLogs([]);
        return;
      }

      setLoadingTasks(true);
      try {
        const [tasksRes, actionsRes, logsRes] = await Promise.all([
          client.getTasks(dateToLoad),
          client.getPendingActions(),
          client.getAgentLogs(),
        ]);
        setTimeline(tasksRes.timeline);
        setChecklist(tasksRes.checklist);
        setPendingActions(actionsRes.actions);
        setAgentLogs(logsRes.logs);
        setStatusDetail(null);
      } catch (err) {
        setStatus("error");
        setStatusDetail(
          err instanceof Error ? err.message : "Failed to load dashboard data",
        );
      } finally {
        setLoadingTasks(false);
      }
    },
    [client, settings.apiKey],
  );

  useEffect(() => {
    void refreshDashboard(selectedDate);
  }, [refreshDashboard, selectedDate]);

  const handleToggleVoice = useCallback(async () => {
    if (status === "listening") {
      const recorder = recorderRef.current;
      if (!recorder) {
        setStatus("idle");
        return;
      }

      setStatus("scheduling");
      setStatusDetail(null);
      try {
        const recorded = await recorder.stop();
        const result = await client.sendVoice(recorded.blob, recorded.filename);
        setLastReply(result.reply_text);
        setWarnings(result.warnings);
        setStatus("done");
        await refreshDashboard(selectedDate);
      } catch (err) {
        setStatus("error");
        setStatusDetail(
          err instanceof Error ? err.message : "Voice command failed",
        );
      } finally {
        recorderRef.current = null;
      }
      return;
    }

    try {
      const recorder = new VoiceRecorder();
      recorderRef.current = recorder;
      await recorder.start();
      setStatus("listening");
      setStatusDetail(null);
      setWarnings([]);
    } catch (err) {
      recorderRef.current = null;
      setStatus("error");
      setStatusDetail(
        err instanceof Error ? err.message : "Unable to access microphone",
      );
    }
  }, [client, refreshDashboard, selectedDate, status]);

  useEffect(() => {
    if (!isTauriRuntime()) return;

    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      unlisten = await listen("jarvis:quick-voice", () => {
        void handleToggleVoice();
      });
    });

    return () => {
      unlisten?.();
    };
  }, [handleToggleVoice]);

  async function handleSubmitText(text: string) {
    setStatus("scheduling");
    setStatusDetail(null);
    setWarnings([]);
    try {
      const result = await client.sendCommand(text);
      setLastReply(result.reply_text);
      setWarnings(result.warnings);
      setStatus("done");
      await refreshDashboard(selectedDate);
    } catch (err) {
      setStatus("error");
      setStatusDetail(err instanceof Error ? err.message : "Command failed");
    }
  }

  async function handleQuickAdd(input: {
    title: string;
    priority: TaskPriority;
    timeHHmm: string;
  }) {
    try {
      const startTime = input.timeHHmm
        ? buildLocalOffsetIso(selectedDate, input.timeHHmm)
        : null;
      await client.createTask({
        title: input.title,
        priority: input.priority,
        scheduledDate: selectedDate,
        startTime,
        durationMins: 30,
        source: "windows",
      });
      await refreshDashboard(selectedDate);
    } catch (err) {
      setStatus("error");
      setStatusDetail(
        err instanceof Error ? err.message : "Failed to add task",
      );
    }
  }

  async function handleToggleTask(task: Task) {
    const nextStatus = task.status === "done" ? "todo" : "done";
    try {
      await client.patchTask(task.id, { status: nextStatus });
      await refreshDashboard(selectedDate);
    } catch (err) {
      setStatus("error");
      setStatusDetail(
        err instanceof Error ? err.message : "Failed to update task",
      );
    }
  }

  async function handleDeleteTask(id: string) {
    try {
      await client.deleteTask(id);
      await refreshDashboard(selectedDate);
    } catch (err) {
      setStatus("error");
      setStatusDetail(
        err instanceof Error ? err.message : "Failed to delete task",
      );
    }
  }

  async function handleApproveAction(
    id: string,
    editedEmail?: SendEmailPayload,
  ) {
    try {
      const res = await client.approveAction(id, editedEmail);
      setPendingActions((prev) => prev.filter((a) => a.id !== id));
      const gmailId =
        typeof res.result.gmailMessageId === "string"
          ? ` (Gmail ID: ${res.result.gmailMessageId})`
          : "";
      setLastReply(`Approved and executed action${gmailId}.`);
      setStatus("done");
    } catch (err) {
      setStatus("error");
      setStatusDetail(
        err instanceof Error ? err.message : "Failed to approve action",
      );
    }
  }

  async function handleRejectAction(id: string) {
    try {
      await client.rejectAction(id);
      setPendingActions((prev) => prev.filter((a) => a.id !== id));
      setLastReply("Draft rejected — no email was sent.");
      setStatus("done");
    } catch (err) {
      setStatus("error");
      setStatusDetail(
        err instanceof Error ? err.message : "Failed to reject action",
      );
    }
  }

  function handleSaveSettings(next: JarvisSettings) {
    const saved = saveSettings(next);
    setSettings(saved);
    setStatus("idle");
    setStatusDetail(null);
  }

  return (
    <div className="min-h-screen bg-[#050810] text-slate-100">
      <CommandBar
        status={status}
        statusDetail={statusDetail}
        lastReply={lastReply}
        warnings={warnings}
        hasApiKey={Boolean(settings.apiKey)}
        onSubmitText={handleSubmitText}
        onToggleVoice={handleToggleVoice}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="mx-auto max-w-7xl px-5 py-6">
        {!settings.apiKey && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
            <p>
              Set your <code className="font-mono">API_BASE_URL</code> and{" "}
              <code className="font-mono">JARVIS_API_KEY</code> in Settings to
              connect to your Cloudflare Worker or local dev API.
            </p>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg bg-amber-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-300"
            >
              Open Settings
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <TimelineChecklist
              selectedDate={selectedDate}
              todayDate={todayDate}
              tomorrowDate={tomorrowDate}
              timeline={timeline}
              checklist={checklist}
              loading={loadingTasks}
              onSelectDate={setSelectedDate}
              onRefresh={() => void refreshDashboard(selectedDate)}
              onQuickAdd={handleQuickAdd}
              onToggleTask={handleToggleTask}
              onDeleteTask={handleDeleteTask}
            />
          </div>

          <div className="flex flex-col gap-6 lg:col-span-5">
            <ApprovalQueue
              actions={pendingActions}
              onApprove={handleApproveAction}
              onReject={handleRejectAction}
            />
            <AgentFeed logs={agentLogs} />
          </div>
        </div>
      </main>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />
    </div>
  );
}

export default App;
