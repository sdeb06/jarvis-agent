import type { AgentLogEntry } from "@jarvis/shared";
import { Activity } from "lucide-react";

interface AgentFeedProps {
  logs: AgentLogEntry[];
}

export function AgentFeed({ logs }: AgentFeedProps) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-slate-800/80 bg-[#0b1120]/90 p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-white">
            Recent Agent Activity
          </h2>
          <p className="text-xs text-slate-400">
            Tasks scheduled, reminders synced &amp; drafts queued
          </p>
        </div>
        <Activity className="h-4 w-4 text-cyan-300" />
      </div>

      {logs.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-800 px-3.5 py-5 text-center text-xs text-slate-500">
          No recent agent activity yet. Send a text or voice command above.
        </p>
      ) : (
        <ul className="flex max-h-80 flex-col gap-2.5 overflow-y-auto pr-1">
          {logs.map((entry) => {
            const taskCount = entry.parsedIntentJson.tasks_to_create.length;
            const reminderCount =
              entry.parsedIntentJson.reminders_to_sync.length;
            const draftCount = entry.parsedIntentJson.email_drafts.length;

            return (
              <li
                key={entry.id}
                className="rounded-xl border border-slate-800/80 bg-slate-950/70 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="truncate font-medium text-slate-300">
                    “{entry.inputText}”
                  </span>
                  <span className="shrink-0">
                    {new Date(entry.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                <p className="mt-1.5 text-slate-200">{entry.responseText}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                  {taskCount > 0 && (
                    <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-cyan-300">
                      +{taskCount} task{taskCount > 1 ? "s" : ""}
                    </span>
                  )}
                  {reminderCount > 0 && (
                    <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-indigo-300">
                      +{reminderCount} reminder{reminderCount > 1 ? "s" : ""}
                    </span>
                  )}
                  {draftCount > 0 && (
                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                      {draftCount} email draft{draftCount > 1 ? "s" : ""}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

