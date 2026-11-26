import { useState, type FormEvent } from "react";
import type { Task, TaskPriority } from "@jarvis/shared";
import {
  Calendar,
  Check,
  Clock,
  Laptop,
  Plus,
  RefreshCw,
  Smartphone,
  Trash2,
} from "lucide-react";

interface TimelineChecklistProps {
  selectedDate: string;
  todayDate: string;
  tomorrowDate: string;
  timeline: Task[];
  checklist: Task[];
  loading: boolean;
  onSelectDate: (date: string) => void;
  onRefresh: () => void;
  onQuickAdd: (input: {
    title: string;
    priority: TaskPriority;
    timeHHmm: string;
  }) => Promise<void>;
  onToggleTask: (task: Task) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
}

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  high: "border-rose-500/35 bg-rose-500/10 text-rose-300",
  medium: "border-amber-500/35 bg-amber-500/10 text-amber-300",
  low: "border-slate-700 bg-slate-800/70 text-slate-300",
};

function formatTimeRange(startTime: string | null, durationMins: number): string {
  if (!startTime) return "";
  const startMs = Date.parse(startTime);
  if (Number.isNaN(startMs)) return "";
  const endMs = startMs + durationMins * 60_000;
  const fmt = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${fmt.format(new Date(startMs))} – ${fmt.format(new Date(endMs))}`;
}

export function TimelineChecklist({
  selectedDate,
  todayDate,
  tomorrowDate,
  timeline,
  checklist,
  loading,
  onSelectDate,
  onRefresh,
  onQuickAdd,
  onToggleTask,
  onDeleteTask,
}: TimelineChecklistProps) {
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [timeHHmm, setTimeHHmm] = useState("");
  const [adding, setAdding] = useState(false);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || adding) return;
    setAdding(true);
    try {
      await onQuickAdd({ title: trimmed, priority, timeHHmm });
      setTitle("");
      setTimeHHmm("");
      setPriority("medium");
    } finally {
      setAdding(false);
    }
  }

  function renderTaskRow(task: Task, isTimed: boolean) {
    const isDone = task.status === "done";
    return (
      <li
        key={task.id}
        data-testid={`task-item-${task.id}`}
        className={`group flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition ${
          isDone
            ? "border-slate-800/60 bg-slate-900/30 opacity-65"
            : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <button
            type="button"
            onClick={() => void onToggleTask(task)}
            aria-label={`Toggle ${task.title}`}
            aria-pressed={isDone}
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
              isDone
                ? "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                : "border-slate-600 bg-slate-950 text-transparent hover:border-cyan-400"
            }`}
          >
            <Check className="h-3.5 w-3.5" />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {isTimed && task.startTime && (
                <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-cyan-300">
                  <Clock className="h-3 w-3" />
                  {formatTimeRange(task.startTime, task.durationMins)}
                </span>
              )}
              <span
                className={`truncate text-sm font-medium ${
                  isDone ? "line-through text-slate-400" : "text-slate-100"
                }`}
              >
                {task.title}
              </span>
            </div>

            {task.notes && (
              <p className="mt-1 text-xs text-slate-400">{task.notes}</p>
            )}

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${PRIORITY_STYLE[task.priority]}`}
              >
                {task.priority}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-slate-950 px-2 py-0.5 text-[10px] text-slate-400">
                {task.source === "iphone" ? (
                  <>
                    <Smartphone className="h-2.5 w-2.5 text-indigo-300" />
                    iPhone
                  </>
                ) : (
                  <>
                    <Laptop className="h-2.5 w-2.5 text-sky-300" />
                    Windows
                  </>
                )}
              </span>
              {isTimed && (
                <span className="text-[10px] text-slate-500">
                  {task.durationMins}m
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onDeleteTask(task.id)}
          aria-label={`Delete ${task.title}`}
          className="rounded-lg p-1.5 text-slate-500 opacity-70 transition hover:bg-rose-500/15 hover:text-rose-300 group-hover:opacity-100"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </li>
    );
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-slate-800/80 bg-[#0b1120]/90 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">
            Schedule &amp; Checklist
          </h2>
          <p className="text-xs text-slate-400">
            Time-blocked events and daily tasks for {selectedDate}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelectDate(todayDate)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              selectedDate === todayDate
                ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-200"
                : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => onSelectDate(tomorrowDate)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              selectedDate === tomorrowDate
                ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-200"
                : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            Tomorrow
          </button>
          <label className="relative inline-flex items-center">
            <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) onSelectDate(e.target.value);
              }}
              aria-label="Select date"
              className="rounded-lg border border-slate-800 bg-slate-900 py-1 pl-8 pr-2 text-xs text-slate-200 focus:border-cyan-500/50 focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh tasks"
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <form
        onSubmit={handleAdd}
        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800/80 bg-slate-950/70 p-2.5"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Quick add task..."
          aria-label="Quick add task title"
          className="min-w-[180px] flex-1 bg-transparent px-2 py-1 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
        />
        <input
          type="time"
          value={timeHHmm}
          onChange={(e) => setTimeHHmm(e.target.value)}
          aria-label="Optional start time"
          title="Optional start time"
          className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-cyan-500/50 focus:outline-none"
        />
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskPriority)}
          aria-label="Task priority"
          className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-cyan-500/50 focus:outline-none"
        >
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <button
          type="submit"
          disabled={!title.trim() || adding}
          className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/30 disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add</span>
        </button>
      </form>

      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Time-Blocked Timeline ({timeline.length})
            </h3>
          </div>
          {timeline.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 px-3.5 py-4 text-center text-xs text-slate-500">
              No time-blocked sessions for this date.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {timeline.map((t) => renderTaskRow(t, true))}
            </ul>
          )}
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Checklist ({checklist.length})
            </h3>
          </div>
          {checklist.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 px-3.5 py-4 text-center text-xs text-slate-500">
              Checklist is clear.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {checklist.map((t) => renderTaskRow(t, false))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

