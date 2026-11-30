import type { OpenCodeMessage } from "../../../integrations/harness/providers/opencode/opencodeClient";
import { toolKindFromName } from "../../../integrations/harness/providers/opencode/opencodeProtocol";

/** One shell command a session ran, read from its saved transcript. */
export type ShellHistoryEntry = {
  /** Tool call identity, stable across reads. */
  id: string;
  command: string;
  status: string;
  /** Captured output, trimmed to a readable amount. */
  output?: string;
  /** Epoch ms of the message that ran it. */
  at?: number;
};

/** How many commands the history keeps and how much output each one holds. */
export const SHELL_HISTORY_LIMIT = 50;
export const SHELL_HISTORY_OUTPUT_LIMIT = 8_000;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function textOf(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return undefined;
  const text = value
    .map((part) => {
      const item = record(part);
      return typeof item?.text === "string" ? item.text : "";
    })
    .join("");
  return text || undefined;
}

/**
 * Reads the shell commands out of a session transcript, newest first. The
 * transcript keeps every command, including the quick ones that disappear from
 * the running list before the next poll.
 */
export function shellHistoryFromMessages(
  messages: readonly OpenCodeMessage[],
  limit = SHELL_HISTORY_LIMIT,
): ShellHistoryEntry[] {
  // A transcript copy can arrive twice: the same call id in two parts, or the
  // same run recorded under two ids in one message. Two identical rows in the
  // panel are noise, so each run is kept once — and a repeated id keeps the
  // fresher copy, which is the one that carries the output.
  const byId = new Map<string, ShellHistoryEntry>();
  const seenRuns = new Set<string>();
  for (const message of messages) {
    const info = record(message.info);
    const createdAt = record(info?.time)?.created;
    const at = typeof createdAt === "number" ? createdAt : undefined;
    for (const part of message.parts ?? []) {
      const item = record(part);
      if (item?.type !== "tool") continue;
      const name =
        typeof item.tool === "string"
          ? item.tool
          : typeof item.name === "string"
            ? item.name
            : "";
      if (!name || toolKindFromName(name) !== "shell") continue;
      const state = record(item.state);
      const input = record(state?.input);
      const command =
        typeof input?.command === "string" ? input.command : undefined;
      if (!command?.trim()) continue;
      const output = textOf(state?.output) ?? textOf(state?.content);
      const id =
        typeof item.callID === "string"
          ? item.callID
          : typeof item.id === "string"
            ? item.id
            : `${name}:${byId.size}`;
      const status =
        typeof state?.status === "string" ? state.status : "completed";
      const runKey = `${at ?? ""}\u0000${command.trim()}\u0000${status}`;
      const entry: ShellHistoryEntry = {
        id,
        command,
        status,
        ...(output
          ? { output: output.slice(-SHELL_HISTORY_OUTPUT_LIMIT) }
          : {}),
        ...(at !== undefined ? { at } : {}),
      };
      if (byId.has(id)) {
        // The newer copy wins, but never lose output the older one had.
        const previous = byId.get(id);
        byId.set(id, {
          ...entry,
          ...(entry.output ?? previous?.output
            ? { output: entry.output ?? previous?.output }
            : {}),
        });
        continue;
      }
      if (seenRuns.has(runKey)) continue;
      seenRuns.add(runKey);
      byId.set(id, entry);
    }
  }
  return [...byId.values()].reverse().slice(0, limit);
}

/** Whether a history entry finished without an error. */
export function shellHistorySucceeded(entry: ShellHistoryEntry): boolean {
  const status = entry.status.toLowerCase();
  return (
    status === "completed" ||
    status === "success" ||
    status === "succeeded"
  );
}

/** Whether a history entry is still running. */
export function shellHistoryRunning(entry: ShellHistoryEntry): boolean {
  const status = entry.status.toLowerCase();
  return (
    status === "running" ||
    status === "in_progress" ||
    status === "in-progress" ||
    status === "pending"
  );
}
