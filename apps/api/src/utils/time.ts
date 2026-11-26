export function formatDateInTimezone(date: Date, timezone: string): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

export function addDaysToYmd(ymd: string, days: number): string {
  const [yStr, mStr, dStr] = ymd.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getTimezoneOffsetMs(instant: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);

  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number(part.value);
    }
  }

  const hour = (map.hour ?? 0) === 24 ? 0 : (map.hour ?? 0);
  const localAsUtc = Date.UTC(
    map.year ?? instant.getUTCFullYear(),
    (map.month ?? 1) - 1,
    map.day ?? 1,
    hour,
    map.minute ?? 0,
    map.second ?? 0,
  );

  const utcSec = Math.floor(instant.getTime() / 1000) * 1000;
  return localAsUtc - utcSec;
}

export function formatOffsetIso(ms: number, timezone: string): string {
  const offsetMs = getTimezoneOffsetMs(new Date(ms), timezone);
  const totalMinutes = Math.round(offsetMs / 60_000);
  const sign = totalMinutes >= 0 ? "+" : "-";
  const absMins = Math.abs(totalMinutes);
  const offH = String(Math.floor(absMins / 60)).padStart(2, "0");
  const offM = String(absMins % 60).padStart(2, "0");

  const shifted = new Date(ms + offsetMs);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  const ss = String(shifted.getUTCSeconds()).padStart(2, "0");

  return `${y}-${m}-${d}T${hh}:${mm}:${ss}${sign}${offH}:${offM}`;
}

export function localDateTimeToUtcMs(
  ymd: string,
  hour: number,
  minute: number,
  timezone: string,
): number {
  const [yStr, mStr, dStr] = ymd.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const approxUtc = Date.UTC(y, m - 1, d, hour, minute, 0, 0);
  const offsetMs = getTimezoneOffsetMs(new Date(approxUtc), timezone);
  return approxUtc - offsetMs;
}

export function getDayBoundsIso(
  ymd: string,
  timezone: string,
): { timeMin: string; timeMax: string } {
  const startMs = localDateTimeToUtcMs(ymd, 0, 0, timezone);
  const endMs = localDateTimeToUtcMs(ymd, 23, 59, timezone) + 59_999;
  return {
    timeMin: new Date(startMs).toISOString(),
    timeMax: new Date(endMs).toISOString(),
  };
}

