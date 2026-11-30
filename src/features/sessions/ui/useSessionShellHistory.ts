import {
  createContext,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { listRecentOpenCodeSessionMessages } from "../../../integrations/harness/providers/opencode/opencode";
import {
  shellHistoryFromMessages,
  type ShellHistoryEntry,
} from "../model/shellHistory";

/** While a turn runs, the transcript is read again on this cadence. */
const HISTORY_POLL_MS = 3_000;

/** Where a row reads its command's output from, when it expands. */
export type ShellHistoryScopeValue = {
  cwd: string;
  /** Provider session id: the transcript is read by it, not by the app id. */
  providerSessionId: string;
  /** A turn is running, so the transcript is worth re-reading. */
  busy: boolean;
};

export const ShellHistoryScope = createContext<ShellHistoryScopeValue | null>(
  null,
);

/** What changed between reads, cheap to compare. */
function historySignature(entries: readonly ShellHistoryEntry[]): string {
  return entries
    .map(
      (entry) =>
        `${entry.id}:${entry.status}:${entry.at ?? -1}:${
          entry.output?.length ?? -1
        }`,
    )
    .join("|");
}

/**
 * The shell commands a session ran, read from its transcript. The server only
 * lists what is still running, so quick commands would otherwise never appear.
 * One read happens when the panel opens; while the session's turn runs the
 * read repeats, or new commands would wait for the turn to end (or a tab
 * reopen) to show up. A manual refresh reads again.
 */
export function useSessionShellHistory(
  cwd: string | null,
  sessionId: string | null,
  enabled: boolean,
  busy = false,
): {
  history: ShellHistoryEntry[];
  loading: boolean;
  /** Whether a transcript read succeeded, so the list can be trusted. */
  loaded: boolean;
  refresh: () => void;
} {
  const [history, setHistory] = useState<ShellHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [nonce, setNonce] = useState(0);
  // A refresh reads again; only a different session starts from empty.
  const sessionKey = useRef("");
  // Hiding the pane pauses the read. Showing it again is not a refresh: the
  // transcript is only read once per session unless the user asks.
  const lastRead = useRef({ key: "", nonce: -1 });
  // One transcript read at a time; a poll tick during one is skipped.
  const reading = useRef(false);
  // The last result applied to state. Identical reads leave state alone, so
  // polling does not re-render rows every tick.
  const applied = useRef({ key: "", signature: "" });
  // Mirrors `loaded`, read inside the effect without re-subscribing.
  const loadedRef = useRef(false);

  useEffect(() => {
    const key = `${cwd ?? ""}\n${sessionId ?? ""}`;
    if (sessionKey.current !== key) {
      sessionKey.current = key;
      setHistory([]);
      setLoaded(false);
      loadedRef.current = false;
      applied.current = { key: "", signature: "" };
      lastRead.current = { key: "", nonce: -1 };
    }
    if (!cwd || !sessionId || !enabled) return;
    if (lastRead.current.key === key && lastRead.current.nonce === nonce) return;
    let cancelled = false;
    reading.current = true;
    // A first read (or one for a new session) shows loading; repeats stay
    // quiet so polling does not flash the list.
    if (!loadedRef.current) setLoading(true);
    void listRecentOpenCodeSessionMessages({ cwd, sessionId })
      .then((messages) => {
        if (cancelled) return;
        lastRead.current = { key, nonce };
        const next = shellHistoryFromMessages(messages);
        const signature = historySignature(next);
        if (
          applied.current.key === key &&
          applied.current.signature === signature
        )
          return;
        applied.current = { key, signature };
        setHistory(next);
        setLoaded(true);
        loadedRef.current = true;
      })
      .catch(() => {
        /* keep the last read */
      })
      .finally(() => {
        reading.current = false;
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cwd, sessionId, enabled, nonce]);

  // Live history during a turn: read once as it starts, then on a cadence.
  // Hiding the pane pauses this with the rest of the panel's polling.
  useEffect(() => {
    if (!busy || !enabled) return;
    setNonce((value) => value + 1);
    const timer = setInterval(() => {
      if (reading.current) return;
      setNonce((value) => value + 1);
    }, HISTORY_POLL_MS);
    return () => clearInterval(timer);
  }, [busy, enabled]);

  const refresh = useCallback(() => setNonce((value) => value + 1), []);

  return { history, loading, loaded, refresh };
}
