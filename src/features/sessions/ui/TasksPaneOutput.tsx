import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { readOpenCodeShellOutput } from "../../../integrations/harness/providers/opencode/opencode";
import { copyText } from "../../../platform/tauri/clipboard";
import { isShellRunning, type BackgroundShell } from "../model/backgroundShells";

/** How much output a running task row loads when expanded. */
const OUTPUT_LIMIT = 12_000;
/** While a command runs, its output is read again this often. */
const OUTPUT_POLL_MS = 1_500;

/**
 * The output of a live command. A running command is read again every couple
 * of seconds, so the panel follows it instead of showing a stale snapshot.
 */
export function useShellOutput(
  cwd: string,
  shell: BackgroundShell,
  fallback: string | undefined,
  expanded: boolean,
): { output: string | undefined; loading: boolean } {
  const [output, setOutput] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const live = isShellRunning(shell);

  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const read = () => {
      void readOpenCodeShellOutput({ cwd, id: shell.id, limit: OUTPUT_LIMIT })
        .then((result) =>
          setOutput(result.output.trim() ? result.output : (fallback ?? "")),
        )
        .catch(() => setOutput((previous) => previous ?? fallback ?? ""))
        .finally(() => {
          if (cancelled) return;
          setLoading(false);
          if (live) timer = setTimeout(read, OUTPUT_POLL_MS);
        });
    };

    setLoading(true);
    read();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [cwd, shell.id, expanded, live, fallback]);

  return { output, loading };
}

/** A copy button for a block of output, with the copied feedback. */
export function CopyOutputButton({ text }: { text: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = () => {
    void copyText(text)
      .then(() => {
        setCopied(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1_500);
      })
      .catch(() => {
        /* clipboard unavailable */
      });
  };

  return (
    <button
      type="button"
      onClick={copy}
      className="flex items-center gap-1 text-[10.5px] text-content/45 hover:text-content"
    >
      {copied ? <Check aria-hidden className="size-3" /> : <Copy aria-hidden className="size-3" />}
      {copied ? t("composer.shells_copied") : t("composer.shells_output_copy")}
    </button>
  );
}

/** A copy button for the command line. */
export function CopyCommandButton({ command }: { command: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return (
    <button
      type="button"
      title={t("composer.shells_copy")}
      aria-label={t("composer.shells_copy")}
      onClick={() => {
        void copyText(command)
          .then(() => {
            setCopied(true);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopied(false), 1_500);
          })
          .catch(() => {
            /* clipboard unavailable */
          });
      }}
      className="grid size-5 shrink-0 place-items-center rounded text-content/30 hover:bg-content/8 hover:text-content"
    >
      {copied ? <Check aria-hidden className="size-3" /> : <Copy aria-hidden className="size-3" />}
    </button>
  );
}

/** The expandable output box at the bottom of a command row. */
export function ShellOutputPanel({
  output,
  loading,
}: {
  output: string | undefined;
  loading: boolean;
}) {
  const { t } = useLocale();
  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-stroke bg-background-base/60">
      <div className="flex items-center gap-2 border-b border-stroke px-2.5 py-1 text-[10px] text-content/40">
        <span>{t("composer.shells_output")}</span>
        {output?.trim() ? (
          <span className="ml-auto">
            <CopyOutputButton text={output} />
          </span>
        ) : null}
      </div>
      <pre className="max-h-60 overflow-auto overscroll-contain px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-content/70">
        {loading
          ? t("composer.shells_loading")
          : output?.trim()
            ? output
            : t("composer.shells_output_empty")}
      </pre>
    </div>
  );
}
