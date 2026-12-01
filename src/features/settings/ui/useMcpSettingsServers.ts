import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCachedMcpSettings,
  loadMcpSettings,
  subscribeMcpSettings,
  type McpSettingsSnapshot,
} from "../data/mcpSettingsCache";
import { EMPTY_SNAPSHOT, type ServerRow } from "./McpSettingsFormat";

/** Discovery plus the cache subscription and the per-row busy state. */
export function useMcpSettingsServers(
  cwd: string,
  loginProvider: (server: ServerRow) => Promise<void>,
) {
  const cached = getCachedMcpSettings(cwd);
  const [servers, setServers] = useState<ServerRow[]>(cached?.servers ?? []);
  const [loading, setLoading] = useState(!cached);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState(cached?.error ?? "");
  const refreshGeneration = useRef(0);

  const applySnapshot = useCallback((snapshot: McpSettingsSnapshot) => {
    setServers(snapshot.servers);
    setError(snapshot.error);
    setLoading(false);
  }, []);

  useEffect(
    () => subscribeMcpSettings(cwd, applySnapshot),
    [cwd, applySnapshot],
  );

  const refresh = useCallback(
    async (force = true) => {
      const generation = ++refreshGeneration.current;
      const previous = getCachedMcpSettings(cwd);
      if (!force) {
        setServers(previous?.servers ?? EMPTY_SNAPSHOT.servers);
        setError(previous?.error ?? "");
      }
      setLoading(force || !previous);
      await loadMcpSettings(cwd, force);
      if (generation === refreshGeneration.current) {
        applySnapshot(getCachedMcpSettings(cwd) ?? EMPTY_SNAPSHOT);
      }
    },
    [cwd, applySnapshot],
  );

  useEffect(() => {
    // A server can connect or drop while the page was closed. Revalidate on
    // every mount instead of rendering the session's first snapshot forever.
    void refresh(true);
    return () => {
      refreshGeneration.current += 1;
    };
  }, [refresh]);

  async function login(server: ServerRow) {
    setBusy(server.name);
    setError("");
    try {
      await loginProvider(server);
      await refresh();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(null);
    }
  }

  return { servers, loading, busy, error, setError, refresh, login };
}
