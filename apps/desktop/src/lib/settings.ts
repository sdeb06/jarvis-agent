export interface JarvisSettings {
  apiBaseUrl: string;
  apiKey: string;
}

const STORAGE_KEY = "jarvis.settings.v1";

const DEFAULT_SETTINGS: JarvisSettings = {
  apiBaseUrl: "http://localhost:8787",
  apiKey: "",
};

export function loadSettings(): JarvisSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<JarvisSettings>;
    return {
      apiBaseUrl:
        typeof parsed.apiBaseUrl === "string" && parsed.apiBaseUrl.trim()
          ? parsed.apiBaseUrl.trim().replace(/\/+$/, "")
          : DEFAULT_SETTINGS.apiBaseUrl,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(next: JarvisSettings): JarvisSettings {
  const normalized: JarvisSettings = {
    apiBaseUrl: next.apiBaseUrl.trim().replace(/\/+$/, "") || DEFAULT_SETTINGS.apiBaseUrl,
    apiKey: next.apiKey.trim(),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getAutostartEnabled(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const { isEnabled } = await import("@tauri-apps/plugin-autostart");
  return isEnabled();
}

export async function setAutostartEnabled(next: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const { enable, disable, isEnabled } = await import(
    "@tauri-apps/plugin-autostart"
  );
  if (next) {
    await enable();
  } else {
    await disable();
  }
  return isEnabled();
}

