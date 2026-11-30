import { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  listOpenCodeShells,
  readOpenCodeShellOutput,
} from "../../../integrations/harness/providers/opencode/opencode";
import { useLocale } from "../../../shared/lib/locale";
import type { Block } from "../model/session";
import {
  ShellHistoryScope,
  useSessionShellHistory,
} from "./useSessionShellHistory";

/** Bytes read per page; the service pages the output with a cursor. */
const PAGE_LIMIT = 12_000;
const POLL_MS = 1_500;

/**
 * Shell id by directory and command, kept across mounts. The service lists
 * only running shells, so a page opened after the command finished would have
 * no way to ask for its output; the id is remembered while it runs.
 */
const shellIds = new Map<string, string>();

/**
 * The output of the shell command behind a transcript row. Each read is one
 * page from the service cursor; a run that is still going keeps reading, and a
 * finished one offers "load more" until the service says it is complete.
 */
export function ShellCommandOutput({
  block,
  open,
}: {
  block: Block;
  open: boolean;
}) {
  const { t } = useLocale();
  const scope = useContext(ShellHistoryScope);
  const cwd = scope?.cwd;
  const callId = block.tool?.callId;
  const running =
    block.tool?.status === "running" || block.tool?.status === "pending";
  const history = useSessionShellHistory(
    cwd ?? null,
    scope?.providerSessionId ?? null,
    open && !!scope,
    scope?.busy || running,
  );
  const entry = callId
    ? history.history.find((item) => item.id === callId)
    : undefined;
  const command = entry?.command.trim();
  const [loaded, setLoaded] = useState("");
  const [more, setMore] = useState(false);
  const [reading, setReading] = useState(false);
  const cursor = useRef(0);
  const shellId = useRef<string | undefined>(undefined);

  useEffect(() => {
    setLoaded("");
    setMore(false);
    cursor.current = 0;
    shellId.current = undefined;
  }, [callId, open]);

  const loadPage = useCallback(async () => {
    if (!cwd || !command) return;
    const key = `${cwd}\u0000${command}`;
    let id = shellId.current ?? shellIds.get(key);
    if (!id) {
      const shells = await listOpenCodeShells({ cwd }).catch(() => []);
      id = shells.find((shell) => shell.command.trim() === command)?.id;
      if (!id) return;
      shellIds.set(key, id);
    }
    shellId.current = id;
    const page = await readOpenCodeShellOutput({
      cwd,
      id,
      cursor: cursor.current,
      limit: PAGE_LIMIT,
    });
    setLoaded((previous) => previous + page.output);
    cursor.current = page.cursor;
    setMore(page.truncated);
  }, [cwd, command]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      setReading(true);
      try {
        if (!cancelled) await loadPage();
      } finally {
        if (!cancelled) {
          setReading(false);
          if (running) timer = setTimeout(tick, POLL_MS);
        }
      }
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [open, running, loadPage]);

  const text = (loaded || entry?.output || block.tool?.detail || "").trim();
  const loading = open && !text && (running || history.loading);
  const box = useRef<HTMLPreElement>(null);

  // A page that arrives while the command runs is the newest output: keep the
  // reader at the end instead of leaving the box parked at the first line.
  useEffect(() => {
    if (!running || !box.current) return;
    box.current.scrollTop = box.current.scrollHeight;
  }, [loaded, running]);

  return (
    <div className="mb-1 min-w-0">
      <pre
        ref={box}
        data-shell-output
        className="max-h-64 min-w-0 overflow-auto whitespace-pre-wrap break-words rounded-md border border-stroke/60 bg-content/4 px-2.5 py-2 font-mono text-[11.5px] leading-[1.55] text-content/70"
      >
        {text ||
          (loading ? t("transcript.output_loading") : t("composer.shells_output_empty"))}
      </pre>
      {more ? (
        <div className="mt-1 flex items-center gap-2 text-[10.5px] text-content/40">
          <span>{t("transcript.shell_output_truncated")}</span>
          <button
            type="button"
            disabled={reading}
            onClick={() => void loadPage()}
            className="rounded px-1.5 py-0.5 text-accent hover:bg-content/8 disabled:opacity-40"
          >
            {t("transcript.shell_output_more")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
