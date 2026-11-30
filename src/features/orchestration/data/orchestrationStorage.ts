import { invoke } from "../../../platform/tauri/invoke";
import {
  normalizeOrchestrationRun,
  type OrchestrationRun,
} from "../model/orchestrationState";

/** Bridge calls that back an orchestration run. Kept out of `model/`. */
export type OrchestrationStorage = {
  save(run: OrchestrationRun): Promise<void>;
  load(id: string): Promise<OrchestrationRun | null>;
  enable(id: string, cwd: string): Promise<string>;
  disable(id: string): Promise<void>;
  scopes(cwd: string, files: string[]): Promise<string[]>;
  resolvePath(path: string): Promise<string>;
};

/** Narrows persisted JSON before it reaches the orchestration model. */
function isStoredRun(value: unknown, leadId: string): value is OrchestrationRun {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const run = value as Record<string, unknown>;
  return (
    (run.version === 1 || run.version === 2) &&
    run.leadId === leadId &&
    Array.isArray(run.tasks)
  );
}

export const orchestrationStorage: OrchestrationStorage = {
  save: (run) =>
    invoke("control_save", { leadId: run.leadId, state: JSON.stringify(run) }),
  load: async (id) => {
    const raw = await invoke<string | null>("control_load", { leadId: id });
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isStoredRun(parsed, id))
      throw new Error("Unsupported orchestration history");
    return normalizeOrchestrationRun(parsed);
  },
  enable: (sessionId, cwd) => invoke("control_enable", { sessionId, cwd }),
  disable: (sessionId) => invoke("control_disable", { sessionId }),
  scopes: (cwd, files) => invoke("control_scopes", { cwd, files }),
  resolvePath: (path) => invoke("control_write_path", { path }),
};
