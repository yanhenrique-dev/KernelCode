import { invoke } from "../../../platform/tauri/invoke";
import { listOpenCodeMcp } from "../../../integrations/harness/providers/opencode/opencode";
import type { McpConnection } from "../model/mcp";

type McpServerRow = McpConnection & { status: string; error?: string };

export type McpSettingsSnapshot = {
  servers: McpServerRow[];
  error: string;
};

const snapshots = new Map<string, McpSettingsSnapshot>();
const requests = new Map<string, Promise<McpSettingsSnapshot>>();
const listeners = new Map<
  string,
  Set<(snapshot: McpSettingsSnapshot) => void>
>();

/** The provider's state, named the way the settings row renders it. */
const STATUS_LABELS: Record<string, string> = {
  connected: "Connected",
  pending: "Pending",
  disabled: "Disabled",
  failed: "Failed",
  needs_auth: "NeedsAuth",
};

export function getCachedMcpSettings(
  cwd: string,
): McpSettingsSnapshot | undefined {
  return snapshots.get(cwd);
}

export function subscribeMcpSettings(
  cwd: string,
  listener: (snapshot: McpSettingsSnapshot) => void,
): () => void {
  const subscribers = listeners.get(cwd) ?? new Set();
  subscribers.add(listener);
  listeners.set(cwd, subscribers);
  return () => {
    subscribers.delete(listener);
    if (subscribers.size === 0) listeners.delete(cwd);
  };
}

function publish(cwd: string, snapshot: McpSettingsSnapshot) {
  snapshots.set(cwd, snapshot);
  listeners.get(cwd)?.forEach((listener) => listener(snapshot));
}

/** Discovery is shared across settings and pickers. */
export function loadMcpSettings(
  cwd: string,
  force = false,
): Promise<McpSettingsSnapshot> {
  let request = requests.get(cwd);
  if (!request || force) {
    request = fetchMcpSettings(cwd).then((snapshot) => {
      if (requests.get(cwd) === request) {
        publish(cwd, snapshot);
        // A discovery failure is transient; do not pin it for the session.
        if (snapshot.error) requests.delete(cwd);
      }
      return snapshot;
    });
    requests.set(cwd, request);
  }
  return request;
}

async function fetchMcpSettings(cwd: string): Promise<McpSettingsSnapshot> {
  try {
    const configured = await invoke<McpConnection[]>("mcp_discover", { cwd });
    const live = await liveStatus(cwd, configured);
    const servers = configured.map((server) => {
      if (server.enabled === false) return { ...server, status: "Disabled" };
      const state = live?.get(server.name);
      if (!state) return { ...server, status: "Configured" };
      return {
        ...server,
        status: STATUS_LABELS[state.status] ?? state.status,
        ...(state.error ? { error: state.error } : {}),
      };
    });
    return { servers, error: "" };
  } catch (cause) {
    return { servers: [], error: String(cause) };
  }
}

/**
 * The files say which servers exist; the provider says which ones actually
 * connect. A provider that is not reachable leaves the file answer in place.
 */
async function liveStatus(
  cwd: string,
  configured: McpConnection[],
): Promise<Map<string, { status: string; error?: string }> | null> {
  if (configured.length === 0) return null;
  try {
    const servers = await listOpenCodeMcp({ cwd });
    return new Map(
      servers.map((server) => [
        server.name,
        {
          status: server.status,
          ...(server.error ? { error: server.error } : {}),
        },
      ]),
    );
  } catch {
    return null;
  }
}

/** Test helper: forget every project's discovery cache and subscriptions. */
export function clearMcpSettingsCache(): void {
  snapshots.clear();
  requests.clear();
  listeners.clear();
}
