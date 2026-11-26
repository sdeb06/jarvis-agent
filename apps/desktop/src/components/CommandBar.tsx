import { useState, type FormEvent } from "react";
import {
  Loader2,
  Mic,
  Send,
  Settings,
  Sparkles,
  Square,
} from "lucide-react";

export type CommandStatus =
  | "idle"
  | "listening"
  | "scheduling"
  | "done"
  | "error";

interface CommandBarProps {
  status: CommandStatus;
  statusDetail: string | null;
  lastReply: string | null;
  warnings: string[];
  hasApiKey: boolean;
  onSubmitText: (text: string) => Promise<void>;
  onToggleVoice: () => Promise<void>;
  onOpenSettings: () => void;
}

const STATUS_BADGE: Record<
  CommandStatus,
  { label: string; classes: string; dot: string }
> = {
  idle: {
    label: "Ready",
    classes: "border-slate-800 bg-slate-900/80 text-slate-300",
    dot: "bg-slate-400",
  },
  listening: {
    label: "Listening...",
    classes: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    dot: "bg-rose-400 animate-pulse",
  },
  scheduling: {
    label: "Scheduling...",
    classes: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
    dot: "bg-cyan-400 animate-ping",
  },
  done: {
    label: "Done",
    classes: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    dot: "bg-emerald-400",
  },
  error: {
    label: "Attention",
    classes: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    dot: "bg-amber-400",
  },
};

export function CommandBar({
  status,
  statusDetail,
  lastReply,
  warnings,
  hasApiKey,
  onSubmitText,
  onToggleVoice,
  onOpenSettings,
}: CommandBarProps) {
  const [input, setInput] = useState("");
  const badge = STATUS_BADGE[status];
  const isBusy = status === "scheduling";
  const isListening = status === "listening";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isBusy || isListening) return;
    setInput("");
    await onSubmitText(trimmed);
  }

  return (
    <header className="border-b border-slate-800/80 bg-[#080d1a]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.12)]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-white">
                  Jarvis Command Center
                </h1>
                <span className="hidden rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline-block">
                  Ctrl+Shift+Space
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Single-user personal AI schedule, tasks &amp; guarded actions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              data-testid="command-status"
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${badge.classes}`}
            >
              <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
              <span>{badge.label}</span>
            </div>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open Settings"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                hasApiKey
                  ? "border-slate-800 bg-slate-900/90 text-slate-200 hover:border-slate-700 hover:bg-slate-800"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              <span>{hasApiKey ? "Settings" : "Configure API Key"}</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isBusy || isListening}
              placeholder={
                isListening
                  ? "Listening via microphone... click Stop when finished"
                  : "Tell Jarvis what to schedule, remind, or draft..."
              }
              aria-label="Jarvis command input"
              className="w-full rounded-xl border border-slate-800 bg-slate-950/90 px-4 py-2.5 pr-12 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!input.trim() || isBusy || isListening}
              aria-label="Send command"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg bg-cyan-500/20 p-1.5 text-cyan-300 transition hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-35"
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => void onToggleVoice()}
            disabled={isBusy}
            aria-label={isListening ? "Stop voice capture" : "Push to talk"}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition disabled:opacity-50 ${
              isListening
                ? "border-rose-500/60 bg-rose-500/20 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.22)] hover:bg-rose-500/30"
                : "border-slate-700 bg-slate-900 text-slate-100 hover:border-cyan-500/50 hover:bg-slate-800"
            }`}
          >
            {isListening ? (
              <>
                <Square className="h-4 w-4 fill-current" />
                <span>Stop &amp; Send</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4 text-cyan-300" />
                <span className="hidden sm:inline">Push to Talk</span>
              </>
            )}
          </button>
        </form>

        {(lastReply || statusDetail || warnings.length > 0) && (
          <div className="flex flex-col gap-1.5 rounded-xl border border-slate-800/80 bg-slate-900/50 px-3.5 py-2.5 text-xs">
            {lastReply && (
              <p className="text-slate-200">
                <span className="mr-1.5 font-semibold text-cyan-300">
                  Jarvis:
                </span>
                {lastReply}
              </p>
            )}
            {statusDetail && (
              <p className="text-amber-300">{statusDetail}</p>
            )}
            {warnings.map((w, idx) => (
              <p key={idx} className="text-slate-400">
                • {w}
              </p>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}

