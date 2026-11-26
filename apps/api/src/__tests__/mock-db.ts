import { getTableName, type SQL, type Table } from "drizzle-orm";
import type { JarvisDb } from "../db";
import {
  agentLogs,
  pendingActions,
  tasks,
  type AgentLogRow,
  type PendingActionRow,
  type TaskRow,
} from "../db/schema";

interface FilterPredicate {
  columnKey: string;
  op: "eq" | "in" | "isNull";
  values: unknown[];
}

function isColumnLike(obj: unknown): obj is { name: string } {
  return (
    typeof obj === "object" &&
    obj !== null &&
    "name" in obj &&
    typeof (obj as { name: unknown }).name === "string" &&
    "table" in obj
  );
}

function isParamLike(obj: unknown): obj is { value: unknown } {
  return (
    typeof obj === "object" &&
    obj !== null &&
    "value" in obj &&
    "encoder" in obj
  );
}

const SNAKE_TO_CAMEL: Record<string, string> = {
  id: "id",
  scheduled_date: "scheduledDate",
  start_time: "startTime",
  duration_mins: "durationMins",
  due_at: "dueAt",
  apple_reminder_id: "appleReminderId",
  google_event_id: "googleEventId",
  created_at: "createdAt",
  updated_at: "updatedAt",
  payload_json: "payloadJson",
  input_text: "inputText",
  parsed_intent_json: "parsedIntentJson",
  response_text: "responseText",
};

function hasQueryChunks(obj: unknown): obj is SQL {
  return (
    typeof obj === "object" &&
    obj !== null &&
    "queryChunks" in obj &&
    Array.isArray((obj as { queryChunks?: unknown[] }).queryChunks)
  );
}

function extractPredicates(expr: SQL | undefined): FilterPredicate[] {
  if (!expr) return [];
  const chunks = (expr as unknown as { queryChunks?: unknown[] }).queryChunks;
  if (!Array.isArray(chunks)) return [];

  const nestedSqls = chunks.filter(hasQueryChunks);
  if (nestedSqls.length > 0) {
    return nestedSqls.flatMap((nested) => extractPredicates(nested));
  }

  let colName: string | null = null;
  let op: "eq" | "in" | "isNull" = "eq";
  const values: unknown[] = [];

  for (const chunk of chunks) {
    if (isColumnLike(chunk)) {
      colName = SNAKE_TO_CAMEL[chunk.name] ?? chunk.name;
    } else if (isParamLike(chunk)) {
      values.push(chunk.value);
    } else if (
      typeof chunk === "object" &&
      chunk !== null &&
      "value" in chunk &&
      Array.isArray((chunk as { value: unknown }).value)
    ) {
      const str = ((chunk as { value: string[] }).value).join("").toLowerCase();
      if (str.includes(" is null")) {
        op = "isNull";
      } else if (str.includes(" in ")) {
        op = "in";
      }
    } else if (Array.isArray(chunk)) {
      for (const item of chunk) {
        if (isParamLike(item)) {
          values.push(item.value);
        }
      }
    }
  }

  if (!colName) return [];
  return [{ columnKey: colName, op, values }];
}

function matchesRow(
  row: Record<string, unknown>,
  predicates: FilterPredicate[],
): boolean {
  for (const pred of predicates) {
    const actual = row[pred.columnKey];
    if (pred.op === "isNull") {
      if (actual !== null && actual !== undefined) return false;
    } else if (pred.op === "eq") {
      if (actual !== pred.values[0]) return false;
    } else {
      if (!pred.values.includes(actual)) return false;
    }
  }
  return true;
}

export interface MockDbStore {
  tasks: TaskRow[];
  pendingActions: PendingActionRow[];
  agentLogs: AgentLogRow[];
}

export function createMockDb(): { db: JarvisDb; store: MockDbStore } {
  const store: MockDbStore = {
    tasks: [],
    pendingActions: [],
    agentLogs: [],
  };

  function getRows(table: Table): Record<string, unknown>[] {
    const name = getTableName(table);
    if (name === getTableName(tasks)) return store.tasks;
    if (name === getTableName(pendingActions)) return store.pendingActions;
    if (name === getTableName(agentLogs)) return store.agentLogs;
    throw new Error(`Unsupported table in mock DB: ${name}`);
  }

  const db = {
    select() {
      return {
        from(table: Table) {
          let predicates: FilterPredicate[] = [];
          let limitCount: number | null = null;
          let reverseOrder = false;

          const runQuery = () => {
            const matched = getRows(table)
              .filter((r) => matchesRow(r, predicates))
              .map((r) => ({ ...r }));
            const ordered = reverseOrder ? matched.reverse() : matched;
            return limitCount !== null ? ordered.slice(0, limitCount) : ordered;
          };

          const queryBuilder = {
            where(expr: SQL) {
              predicates = extractPredicates(expr);
              return queryBuilder;
            },
            orderBy(...args: unknown[]) {
              for (const arg of args) {
                const chunks = (
                  arg as { queryChunks?: Array<{ value?: unknown }> }
                )?.queryChunks;
                if (Array.isArray(chunks)) {
                  for (const chunk of chunks) {
                    if (
                      Array.isArray(chunk?.value) &&
                      chunk.value.join("").toLowerCase().includes("desc")
                    ) {
                      reverseOrder = true;
                    }
                  }
                }
              }
              return queryBuilder;
            },
            limit(n: number) {
              limitCount = n;
              return Promise.resolve(runQuery());
            },
            then<TResult1 = Record<string, unknown>[], TResult2 = never>(
              onfulfilled?:
                | ((
                  value: Record<string, unknown>[],
                ) => TResult1 | PromiseLike<TResult1>)
                | null,
              onrejected?:
                | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
                | null,
            ) {
              return Promise.resolve(runQuery()).then(onfulfilled, onrejected);
            },
          };

          return queryBuilder;
        },
      };
    },

    insert(table: Table) {
      return {
        values(input: Record<string, unknown> | Record<string, unknown>[]) {
          const rows = Array.isArray(input) ? input : [input];
          const tableName = getTableName(table);
          const nowIso = new Date().toISOString();
          const inserted: Record<string, unknown>[] = [];

          for (const item of rows) {
            const id =
              typeof item.id === "string" ? item.id : crypto.randomUUID();
            let record: Record<string, unknown>;
            if (tableName === getTableName(tasks)) {
              record = {
                id,
                title: item.title,
                notes: item.notes ?? null,
                status: item.status ?? "todo",
                priority: item.priority ?? "medium",
                scheduledDate: item.scheduledDate,
                startTime: item.startTime ?? null,
                durationMins: item.durationMins ?? 30,
                dueAt: item.dueAt ?? null,
                appleReminderId: item.appleReminderId ?? null,
                googleEventId: item.googleEventId ?? null,
                source: item.source ?? "windows",
                createdAt: item.createdAt ?? nowIso,
                updatedAt: item.updatedAt ?? nowIso,
              };
            } else if (tableName === getTableName(pendingActions)) {
              record = {
                id,
                type: item.type,
                payloadJson: item.payloadJson,
                status: item.status ?? "pending",
                createdAt: item.createdAt ?? nowIso,
              };
            } else {
              record = {
                id,
                inputText: item.inputText,
                parsedIntentJson: item.parsedIntentJson,
                responseText: item.responseText,
                createdAt: item.createdAt ?? nowIso,
              };
            }
            getRows(table).push(record);
            inserted.push({ ...record });
          }

          return {
            returning() {
              return Promise.resolve(inserted);
            },
            then<TResult1 = Record<string, unknown>[], TResult2 = never>(
              onfulfilled?:
                | ((
                  value: Record<string, unknown>[],
                ) => TResult1 | PromiseLike<TResult1>)
                | null,
              onrejected?:
                | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
                | null,
            ) {
              return Promise.resolve(inserted).then(onfulfilled, onrejected);
            },
          };
        },
      };
    },

    update(table: Table) {
      return {
        set(patch: Record<string, unknown>) {
          return {
            where(expr: SQL) {
              const predicates = extractPredicates(expr);
              const tableRows = getRows(table);
              const updated: Record<string, unknown>[] = [];
              for (const row of tableRows) {
                if (matchesRow(row, predicates)) {
                  Object.assign(row, patch);
                  updated.push({ ...row });
                }
              }
              return {
                returning() {
                  return Promise.resolve(updated);
                },
              };
            },
          };
        },
      };
    },

    delete(table: Table) {
      return {
        where(expr: SQL) {
          const predicates = extractPredicates(expr);
          const tableRows = getRows(table);
          const deleted: Record<string, unknown>[] = [];
          for (let i = tableRows.length - 1; i >= 0; i--) {
            const row = tableRows[i];
            if (row && matchesRow(row, predicates)) {
              deleted.push({ ...row });
              tableRows.splice(i, 1);
            }
          }
          return {
            returning() {
              return Promise.resolve(deleted.reverse());
            },
          };
        },
      };
    },
  };

  return { db: db as unknown as JarvisDb, store };
}
