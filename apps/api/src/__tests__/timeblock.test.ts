import { describe, expect, it } from "vitest";
import { buildRawRfc2822Email } from "../services/google";
import { resolveConflictFreeSlot } from "../services/llm";

function decodeBase64UrlUtf8(encoded: string): string {
  const padded = encoded
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(encoded.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

describe("resolveConflictFreeSlot", () => {
  const tz = "Asia/Kolkata";
  const date = "2026-11-26";

  it("keeps a requested slot when there are no conflicts", () => {
    const result = resolveConflictFreeSlot(
      "2026-11-26T14:00:00+05:30",
      45,
      [
        {
          startMs: Date.parse("2026-11-26T10:00:00+05:30"),
          endMs: Date.parse("2026-11-26T11:00:00+05:30"),
          title: "Standup",
        },
      ],
      tz,
      date,
    );

    expect(result.adjusted).toBe(false);
    expect(result.startIso).toBe("2026-11-26T14:00:00+05:30");
    expect(result.endIso).toBe("2026-11-26T14:45:00+05:30");
  });

  it("shifts an overlapping slot cleanly past existing busy events", () => {
    const result = resolveConflictFreeSlot(
      "2026-11-26T10:15:00+05:30",
      60,
      [
        {
          startMs: Date.parse("2026-11-26T10:00:00+05:30"),
          endMs: Date.parse("2026-11-26T11:00:00+05:30"),
          title: "Standup",
        },
        {
          startMs: Date.parse("2026-11-26T11:00:00+05:30"),
          endMs: Date.parse("2026-11-26T11:30:00+05:30"),
          title: "Design Sync",
        },
      ],
      tz,
      date,
    );

    expect(result.adjusted).toBe(true);
    expect(result.startIso).toBe("2026-11-26T11:30:00+05:30");
    expect(result.endIso).toBe("2026-11-26T12:30:00+05:30");
  });
});

describe("buildRawRfc2822Email", () => {
  it("encodes valid RFC 2822 base64url email and strips header CRLF injection", () => {
    const raw = buildRawRfc2822Email(
      "bob@example.com\r\nBcc: attacker@evil.com",
      "Q4 Deck\r\nUpdate",
      "Hi Bob,\nHere is the update.",
    );

    expect(raw).not.toContain("+");
    expect(raw).not.toContain("/");
    expect(raw).not.toContain("=");

    const decoded = decodeBase64UrlUtf8(raw);
    expect(decoded).toContain("To: bob@example.comBcc: attacker@evil.com");
    expect(decoded).toContain("Subject: Q4 Deck Update");
    expect(decoded).toContain('Content-Type: text/plain; charset="UTF-8"');
    expect(decoded).toContain("Hi Bob,\r\nHere is the update.");
  });
});

