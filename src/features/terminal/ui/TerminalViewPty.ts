import type { Terminal } from "@xterm/xterm";
import { useEffect, type RefObject } from "react";
import {
  getPtyStatus,
  killPty,
  resizePty,
  spawnPty,
  subscribePty,
  writePty,
} from "../../../platform/tauri/pty";
import { isOscColorQuery, oscColorReply } from "../model/terminalChrome";
import {
  defaultTerminalTitle,
  scanOscCwd,
  type TerminalMetaPatch,
} from "../model/terminalTab";
import { oscColors } from "./TerminalViewTheme";

type MetaHandler = (patch: TerminalMetaPatch) => void;

/**
 * Teardown still in flight per PTY id. A view that mounts with an id another
 * view (or a StrictMode replay of itself) is still stopping must wait, or the
 * late kill lands on the replacement shell and drops its data handler.
 */
const stoppingPtys = new Map<string, Promise<void>>();

/** One decoder for every chunk: `decode()` resets itself on each call. */
const chunkDecoder = new TextDecoder();

export type TerminalPty = {
  write: (text: string) => void;
  resize: (cols: number, rows: number) => Promise<void>;
  dispose: () => void;
};

type PtyOptions = {
  id: string;
  term: Terminal;
  cwd: () => string;
  isClosed: () => boolean;
  onSpawned: (spawned: boolean) => void;
  meta: () => MetaHandler | undefined;
  runningProcess: () => string | null;
};

/**
 * Owns the PTY side of a terminal: spawn ordering, the write queue, OSC color
 * replies and the teardown barrier shared by same-id remounts.
 */
export function connectTerminalPty({
  id,
  term,
  cwd,
  isClosed,
  onSpawned,
  meta,
  runningProcess,
}: PtyOptions): TerminalPty {
  let oscBuffer = "";
  let unsubscribe = () => {};
  let didStart = false;

  const start = () => {
    if (isClosed()) return;
    unsubscribe = subscribePty(
      id,
      (data) => {
        if (isClosed()) return;
        const onMeta = meta();
        if (onMeta) {
          const text = chunkDecoder.decode(data);
          const scanned = scanOscCwd(text, oscBuffer);
          oscBuffer = scanned.rest;
          if (scanned.cwd) {
            const patch: TerminalMetaPatch = { cwd: scanned.cwd };
            if (!runningProcess()) {
              patch.title = defaultTerminalTitle(scanned.cwd);
            }
            onMeta(patch);
          }
        }
        term.write(data);
      },
      (code) => {
        if (isClosed()) return;
        const status = code == null ? "" : ` (${code})`;
        term.writeln(`\r\n[process exited${status}]`);
      },
    );
    didStart = true;
    return spawnPty(id, cwd(), term.cols, term.rows);
  };

  const starting = (stoppingPtys.get(id) ?? Promise.resolve())
    .then(start)
    .then(() => {
      if (!isClosed()) onSpawned(true);
    })
    .catch((error) => {
      onSpawned(false);
      if (!isClosed()) {
        const message = error instanceof Error ? error.message : String(error);
        term.writeln(`\x1b[31m${message}\x1b[0m`);
      }
      throw error;
    });
  void starting.catch(() => undefined);

  // Writes follow one another; submitting ahead of a pending write would
  // race the async queue and could reorder a paste against a keystroke.
  let pendingWrite: Promise<void> = Promise.resolve();
  const enqueueWrite = (text: string) => {
    pendingWrite = pendingWrite
      .then(() => starting)
      .then(() => (isClosed() ? undefined : writePty(id, text)))
      .catch(() => undefined);
  };

  const dataSub = term.onData((data) => {
    enqueueWrite(data);
  });

  const replyOsc = (code: 10 | 11 | 12, hex: string) => {
    const reply = oscColorReply(code, hex);
    if (reply) {
      enqueueWrite(reply);
    }
    return true;
  };
  const oscFg = term.parser.registerOscHandler(10, (data) =>
    isOscColorQuery(data) ? replyOsc(10, oscColors().fg) : false,
  );
  const oscBg = term.parser.registerOscHandler(11, (data) =>
    isOscColorQuery(data) ? replyOsc(11, oscColors().bg) : false,
  );
  const oscCursor = term.parser.registerOscHandler(12, (data) =>
    isOscColorQuery(data) ? replyOsc(12, oscColors().cursor) : false,
  );

  return {
    write: enqueueWrite,
    resize: (cols, rows) =>
      starting.then(async () => {
        if (isClosed()) return;
        await resizePty(id, cols, rows);
      }),
    dispose: () => {
      dataSub.dispose();
      oscFg.dispose();
      oscBg.dispose();
      oscCursor.dispose();
      const stopping = starting
        .catch(() => undefined)
        .then(() => {
          unsubscribe();
          return didStart ? killPty(id) : undefined;
        })
        .finally(() => {
          if (stoppingPtys.get(id) === stopping) stoppingPtys.delete(id);
        });
      stoppingPtys.set(id, stopping);
    },
  };
}

type ForegroundOptions = {
  id: string;
  enabled: boolean;
  spawned: RefObject<boolean>;
  runningProcess: RefObject<string | null>;
  onMetaChange: RefObject<MetaHandler | undefined>;
  cwd: RefObject<string>;
};

/**
 * Polls the foreground process for the tab title. The interval stops while the
 * window is hidden or blurred so an off-screen view does not fork `ps`.
 */
export function useTerminalForeground({
  id,
  enabled,
  spawned,
  runningProcess,
  onMetaChange,
  cwd,
}: ForegroundOptions): void {
  useEffect(() => {
    if (!enabled) return;
    let lastForeground: string | null = null;
    let inFlight = false;
    const refresh = () => {
      if (!spawned.current) return;
      // Each status read forks `ps`; an off-screen window has no title to paint.
      if (document.hidden) return;
      if (inFlight) return;
      inFlight = true;
      void getPtyStatus(id)
        .then(({ foreground }) => {
          const fg = foreground?.trim() || null;
          runningProcess.current = fg;
          if (fg === lastForeground) return;
          lastForeground = fg;
          onMetaChange.current?.(
            fg
              ? { title: fg, foreground: fg }
              : { title: defaultTerminalTitle(cwd.current), foreground: null },
          );
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    };
    let timer: number | undefined;
    const stop = () => {
      if (timer === undefined) return;
      window.clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      if (document.hidden || timer !== undefined) return;
      refresh();
      timer = window.setInterval(refresh, 1000);
    };
    const sync = () => {
      if (document.hidden) stop();
      else start();
    };
    start();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("blur", stop);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("blur", stop);
    };
  }, [id, enabled, spawned, runningProcess, onMetaChange, cwd]);
}
