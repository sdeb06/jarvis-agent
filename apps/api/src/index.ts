import { Hono } from "hono";
import type { MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import { createDb, type JarvisDb } from "./db";
import type { Env } from "./env";
import { actionRoutes } from "./routes/actions";
import { agentRoutes } from "./routes/agent";
import { iosRoutes } from "./routes/ios";
import { taskRoutes } from "./routes/tasks";
import type { AppEnv } from "./types";

function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;

  for (let i = 0; i < maxLen; i++) {
    const aByte = aBytes[i] ?? 0;
    const bByte = bBytes[i] ?? 0;
    diff |= aByte ^ bByte;
  }

  return diff === 0;
}

const requireApiKey: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.req.path === "/api/health") {
    await next();
    return;
  }

  const expectedKey = c.env.JARVIS_API_KEY;
  if (!expectedKey) {
    return c.json({ error: "Server API key is not configured" }, 500);
  }

  const authHeader = c.req.header("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token || !constantTimeEqual(token, expectedKey)) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  await next();
};

export interface AppDeps {
  getDb?: (env: Env) => JarvisDb;
}

export function createApp(deps: AppDeps = {}) {
  const resolveDb =
    deps.getDb ??
    ((env: Env) => {
      if (!env.DATABASE_URL) {
        throw new Error("DATABASE_URL is not configured.");
      }
      return createDb(env.DATABASE_URL);
    });

  const app = new Hono<AppEnv>();

  app.use(
    "/api/*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
    }),
  );

  app.use("/api/*", requireApiKey);

  app.use("/api/*", async (c, next) => {
    if (c.req.path === "/api/health") {
      await next();
      return;
    }
    c.set("db", resolveDb(c.env));
    await next();
  });

  app.get("/api/health", (c) => {
    return c.json({
      ok: true,
      service: "jarvis-api",
      environment: c.env.ENVIRONMENT ?? "development",
      timezone: c.env.USER_TIMEZONE ?? "Asia/Kolkata",
      timestamp: new Date().toISOString(),
    });
  });

  app.route("/api/agent", agentRoutes);
  app.route("/api/tasks", taskRoutes);
  app.route("/api/actions", actionRoutes);
  app.route("/api/ios", iosRoutes);

  app.onError((err, c) => {
    const message =
      err instanceof Error ? err.message : "Unexpected internal server error";
    return c.json({ error: message }, 500);
  });

  return app;
}

export const app = createApp();
export default app;
