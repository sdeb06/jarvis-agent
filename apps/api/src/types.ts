import type { JarvisDb } from "./db";
import type { Env } from "./env";

export interface AppVariables {
  db: JarvisDb;
}

export interface AppEnv {
  Bindings: Env;
  Variables: AppVariables;
}

