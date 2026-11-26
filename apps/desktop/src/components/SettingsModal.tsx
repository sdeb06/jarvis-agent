import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Power, Server, X } from "lucide-react";
import { createJarvisClient } from "../lib/api";
import {
  getAutostartEnabled,
  isTauriRuntime,
  setAutostartEnabled,
  type JarvisSettings,
} from "../lib/settings";

interface SettingsModalProps {
  open: boolean;
  settings: JarvisSettings;
  onClose: () => void;
  onSave: (next: JarvisSettings) => void;
}

export function SettingsModal({
  open,
  settings,
  onClose,
  onSave,
}: SettingsModalProps) {
  const [apiBaseUrl, setApiBaseUrl] = useState(settings.apiBaseUrl);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [autostart, setAutostart] = useState(false);
  const [autostartBusy, setAutostartBusy] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const inTauri = isTauriRuntime();

  useEffect(() => {
    if (!open) return;
    setApiBaseUrl(settings.apiBaseUrl);
    setApiKey(settings.apiKey);
    setTestResult(null);

    if (inTauri) {
      void getAutostartEnabled()
        .then(setAutostart)
        .catch(() => setAutostart(false));
    }
  }, [open, settings.apiBaseUrl, settings.apiKey, inTauri]);

  if (!open) return null;

  async function handleTestConnection() {
    setTestResult("Checking /api/health...");
    try {
      const client = createJarvisClient({ apiBaseUrl, apiKey });
      const res = await client.healthCheck();
      setTestResult(
        `Connected (${res.service} · ${res.environment} · ${res.timezone ?? "UTC"})`,
      );
    } catch (err) {
      setTestResult(
        err instanceof Error ? err.message : "Failed to reach API",
      );
    }
  }

  async function handleToggleAutostart() {
    if (!inTauri || autostartBusy) return;
    setAutostartBusy(true);
    try {
      const next = await setAutostartEnabled(!autostart);
      setAutostart(next);
    } finally {
      setAutostartBusy(false);
    }
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    onSave({ apiBaseUrl, apiKey });
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Jarvis Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0b1120] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="text-base font-semibold text-white">
            Jarvis Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-xs text-slate-300">
            <span className="font-medium">API Base URL</span>
            <input
              type="url"
              required
              value={apiBaseUrl}
              onChange={(e) => setApiBaseUrl(e.target.value)}
              placeholder="http://localhost:8787"
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none"
            />
            <span className="text-[11px] text-slate-500">
              Use http://localhost:8787 locally or your deployed Cloudflare Worker URL.
            </span>
          </label>

          <label className="flex flex-col gap-1.5 text-xs text-slate-300">
            <span className="font-medium">JARVIS_API_KEY (Bearer Token)</span>
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Paste your JARVIS_API_KEY"
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 pr-10 text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? "Hide API key" : "Show API key"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </label>

          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <Power className="h-4 w-4 text-cyan-300" />
              <div>
                <p className="text-xs font-medium text-slate-200">
                  Launch on Windows Startup
                </p>
                <p className="text-[11px] text-slate-500">
                  {inTauri
                    ? "Runs Jarvis automatically in the system tray at login"
                    : "Available inside the Windows Tauri app"}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autostart}
              disabled={!inTauri || autostartBusy}
              onClick={() => void handleToggleAutostart()}
              className={`relative h-6 w-11 rounded-full transition disabled:opacity-40 ${
                autostart ? "bg-cyan-500" : "bg-slate-700"
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-0 rounded-full bg-white transition ${
                  autostart ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleTestConnection()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Server className="h-3.5 w-3.5 text-cyan-300" />
              <span>Test Connection</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-800 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Save Settings
              </button>
            </div>
          </div>

          {testResult && (
            <p className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300">
              {testResult}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

