import { asRecord, stringField } from "./opencodeProtocol";
import type {
  OpenCodeCommand,
  OpenCodeMcpServer,
  OpenCodePlugin,
  OpenCodeShell,
  OpenCodeSkill,
} from "./opencodeClient";

/** Accept both the bare array and the `{ data: [...] }` envelope the v2 API uses. */
export function listFromResponse(response: unknown): unknown[] {
  if (Array.isArray(response)) return response;
  const data = asRecord(response)?.data;
  return Array.isArray(data) ? data : [];
}

/** A server-reported number is unusable when it is NaN or an infinity. */
function finiteField(
  rec: Record<string, unknown> | null | undefined,
  key: string,
): number | undefined {
  const value = rec?.[key];
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

export function parseShell(entry: unknown): OpenCodeShell {
  const record = asRecord(entry) ?? {};
  const time = asRecord(record.time) ?? {};
  const cwd = stringField(record, "cwd");
  const signal = stringField(record, "signal");
  const exit = finiteField(record, "exit");
  const started = finiteField(time, "started");
  const completed = finiteField(time, "completed");
  return {
    id: stringField(record, "id") ?? "",
    status: stringField(record, "status") ?? "running",
    command: stringField(record, "command") ?? "",
    ...(cwd ? { cwd } : {}),
    ...(exit !== undefined ? { exit } : {}),
    ...(signal ? { signal } : {}),
    ...(started !== undefined ? { startedAt: started } : {}),
    ...(completed !== undefined ? { completedAt: completed } : {}),
  };
}

export function parseShellList(response: unknown): OpenCodeShell[] {
  return listFromResponse(response)
    .map(parseShell)
    .filter((shell) => shell.id !== "");
}

export function parseSkills(response: unknown): OpenCodeSkill[] {
  const list = listFromResponse(response);
  const out: OpenCodeSkill[] = [];
  for (const entry of list) {
    const record = asRecord(entry) ?? {};
    const id = stringField(record, "id")?.trim();
    const path = stringField(record, "path")?.trim();
    if (!id || !path) continue;
    out.push({
      id,
      name: stringField(record, "name")?.trim() || id,
      description: stringField(record, "description") ?? "",
      path,
    });
  }
  return out;
}

export function parseMcpServers(response: unknown): OpenCodeMcpServer[] {
  const list = listFromResponse(response);
  const out: OpenCodeMcpServer[] = [];
  for (const entry of list) {
    const record = asRecord(entry) ?? {};
    const name = stringField(record, "name")?.trim();
    if (!name) continue;
    const state = asRecord(record.status) ?? {};
    const status = stringField(state, "status")?.trim() || "pending";
    const error = stringField(state, "error")?.trim();
    const title = stringField(record, "title")?.trim();
    out.push({
      name,
      status,
      ...(error ? { error } : {}),
      ...(title ? { title } : {}),
    });
  }
  return out;
}

export function parseCommands(response: unknown): OpenCodeCommand[] {
  const list = listFromResponse(response);
  const out: OpenCodeCommand[] = [];
  for (const entry of list) {
    const record = asRecord(entry) ?? {};
    const name = stringField(record, "name")?.trim();
    if (!name) continue;
    const description = stringField(record, "description")?.trim();
    out.push(description ? { name, description } : { name });
  }
  return out;
}

export function parsePlugins(response: unknown): OpenCodePlugin[] {
  const list = listFromResponse(response);
  return list.map((entry) => {
    const record = asRecord(entry) ?? {};
    const source = asRecord(record.source) ?? {};
    const state = asRecord(record.state) ?? {};
    return {
      id: stringField(record, "id") ?? "",
      source: {
        type: stringField(source, "type") ?? "unknown",
        target: stringField(source, "target") ?? undefined,
        version: stringField(source, "version") ?? undefined,
        path: stringField(source, "path") ?? undefined,
        outdated: source.outdated === true ? true : undefined,
        updating: source.updating === true ? true : undefined,
      },
      features: asRecord(record.features) ?? undefined,
      state: {
        status: stringField(state, "status") ?? undefined,
        error: stringField(state, "error") ?? undefined,
        ref: stringField(state, "ref") ?? undefined,
      },
    };
  });
}
