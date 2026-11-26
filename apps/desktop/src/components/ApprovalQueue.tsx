import { useEffect, useState } from "react";
import type { PendingAction, SendEmailPayload } from "@jarvis/shared";
import { CheckCircle2, Mail, ShieldAlert, XCircle } from "lucide-react";

interface ApprovalQueueProps {
  actions: PendingAction[];
  onApprove: (id: string, editedEmail?: SendEmailPayload) => Promise<void>;
  onReject: (id: string) => Promise<void>;
}

function isEmailPayload(
  payload: PendingAction["payloadJson"],
): payload is SendEmailPayload {
  return "to" in payload && "subject" in payload && "body" in payload;
}

interface EmailDraftCardProps {
  action: PendingAction;
  initialPayload: SendEmailPayload;
  onApprove: (id: string, editedEmail?: SendEmailPayload) => Promise<void>;
  onReject: (id: string) => Promise<void>;
}

function EmailDraftCard({
  action,
  initialPayload,
  onApprove,
  onReject,
}: EmailDraftCardProps) {
  const [to, setTo] = useState(initialPayload.to);
  const [subject, setSubject] = useState(initialPayload.subject);
  const [body, setBody] = useState(initialPayload.body);
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);

  useEffect(() => {
    setTo(initialPayload.to);
    setSubject(initialPayload.subject);
    setBody(initialPayload.body);
  }, [initialPayload.to, initialPayload.subject, initialPayload.body]);

  async function handleApprove() {
    if (busy) return;
    setBusy("approve");
    try {
      await onApprove(action.id, { to, subject, body });
    } finally {
      setBusy(null);
    }
  }

  async function handleReject() {
    if (busy) return;
    setBusy("reject");
    try {
      await onReject(action.id);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      data-testid={`pending-action-${action.id}`}
      className="flex flex-col gap-2.5 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
          <Mail className="h-3.5 w-3.5" />
          Email Draft
        </span>
        <span className="text-[10px] text-slate-500">
          {new Date(action.createdAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          <span>To</span>
          <input
            type="email"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            aria-label="Draft recipient"
            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/50 focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          <span>Subject</span>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            aria-label="Draft subject"
            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/50 focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          <span>Body</span>
          <textarea
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            aria-label="Draft body"
            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500/50 focus:outline-none"
          />
        </label>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={() => void handleReject()}
          disabled={busy !== null}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-50"
        >
          <XCircle className="h-3.5 w-3.5" />
          <span>{busy === "reject" ? "Rejecting..." : "Reject"}</span>
        </button>
        <button
          type="button"
          onClick={() => void handleApprove()}
          disabled={busy !== null || !to.trim() || !subject.trim() || !body.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-50"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>{busy === "approve" ? "Sending..." : "Approve & Send"}</span>
        </button>
      </div>
    </div>
  );
}

export function ApprovalQueue({
  actions,
  onApprove,
  onReject,
}: ApprovalQueueProps) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-slate-800/80 bg-[#0b1120]/90 p-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">Approval Queue</h2>
          <p className="text-xs text-slate-400">
            Emails never send automatically — review before sending
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300">
          <ShieldAlert className="h-3 w-3" />
          {actions.length}
        </span>
      </div>

      {actions.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-800 px-3.5 py-5 text-center text-xs text-slate-500">
          No pending email drafts or sensitive actions awaiting approval.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {actions.map((action) =>
            action.type === "send_email" && isEmailPayload(action.payloadJson) ? (
              <EmailDraftCard
                key={action.id}
                action={action}
                initialPayload={action.payloadJson}
                onApprove={onApprove}
                onReject={onReject}
              />
            ) : (
              <div
                key={action.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
              >
                <span className="text-slate-200">
                  {action.type}: {JSON.stringify(action.payloadJson)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onReject(action.id)}
                    className="rounded-md border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => void onApprove(action.id)}
                    className="rounded-md bg-emerald-500/20 px-2.5 py-1 text-emerald-200 hover:bg-emerald-500/30"
                  >
                    Approve
                  </button>
                </div>
              </div>
            ),
          )}
        </div>
      )}
    </section>
  );
}

