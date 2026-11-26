import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import readline from "node:readline/promises";

const REDIRECT_URI = "http://localhost:3333/callback";
const SCOPES = [
  "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/gmail.send",
];

function loadDevVars(): Record<string, string> {
  const devVarsPath = path.resolve(process.cwd(), "apps/api/.dev.vars");
  if (!fs.existsSync(devVarsPath)) {
    return {};
  }

  const vars: Record<string, string> = {};
  const lines = fs.readFileSync(devVarsPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim();
    vars[key] = val;
  }
  return vars;
}

async function resolveCredentials(): Promise<{
  clientId: string;
  clientSecret: string;
}> {
  const devVars = loadDevVars();
  let clientId = process.env.GOOGLE_CLIENT_ID ?? devVars.GOOGLE_CLIENT_ID ?? "";
  let clientSecret =
    process.env.GOOGLE_CLIENT_SECRET ?? devVars.GOOGLE_CLIENT_SECRET ?? "";

  if (!clientId || clientId.startsWith("replace-with-") || !clientSecret || clientSecret.startsWith("replace-with-")) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      if (!clientId || clientId.startsWith("replace-with-")) {
        clientId = (await rl.question("Enter GOOGLE_CLIENT_ID: ")).trim();
      }
      if (!clientSecret || clientSecret.startsWith("replace-with-")) {
        clientSecret = (await rl.question("Enter GOOGLE_CLIENT_SECRET: ")).trim();
      }
    } finally {
      rl.close();
    }
  }

  if (!clientId || !clientSecret) {
    throw new Error(
      "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required.",
    );
  }

  return { clientId, clientSecret };
}

async function main(): Promise<void> {
  const { clientId, clientSecret } = await resolveCredentials();
  const state = crypto.randomBytes(16).toString("hex");

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", SCOPES.join(" "));
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("state", state);

  const server = http.createServer();

  const codePromise = new Promise<string>((resolve, reject) => {
    server.on("request", (req, res) => {
      if (!req.url) {
        res.writeHead(400);
        res.end("Missing URL");
        return;
      }

      const url = new URL(req.url, "http://localhost:3333");
      if (url.pathname !== "/callback") {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }

      const error = url.searchParams.get("error");
      if (error) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end(`Google OAuth error: ${error}`);
        reject(new Error(`Google OAuth error: ${error}`));
        return;
      }

      const returnedState = url.searchParams.get("state");
      const code = url.searchParams.get("code");
      if (returnedState !== state || !code) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("Invalid state or missing authorization code.");
        reject(new Error("Invalid OAuth state or missing code."));
        return;
      }

      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(
        "<h1>Jarvis Google OAuth Complete</h1><p>You can close this tab and return to the terminal.</p>",
      );
      resolve(code);
    });
  });

  await new Promise<void>((resolve) => server.listen(3333, "127.0.0.1", resolve));

  console.log("\nOpen this URL in your browser to authorize Jarvis:\n");
  console.log(authUrl.toString());
  console.log("\nWaiting for OAuth callback on http://localhost:3333/callback ...\n");

  try {
    const code = await codePromise;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      throw new Error(`Token exchange failed (${tokenRes.status}): ${errText}`);
    }

    const tokenJson = (await tokenRes.json()) as {
      refresh_token?: string;
      access_token?: string;
      scope?: string;
    };

    if (!tokenJson.refresh_token) {
      throw new Error(
        "No refresh_token returned. Revoke app access in your Google Account and retry with prompt=consent.",
      );
    }

    console.log("Success! Add this to apps/api/.dev.vars and Cloudflare Secrets:\n");
    console.log(`GOOGLE_REFRESH_TOKEN=${tokenJson.refresh_token}\n`);
  } finally {
    server.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});

