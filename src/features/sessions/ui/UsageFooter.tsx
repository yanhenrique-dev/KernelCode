import { useEffect, useRef, useState, type ReactNode } from "react";
import { Terminal } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { useNow } from "../../../shared/lib/useNow";
import { HarnessIcon } from "./HarnessIcon";
import { Popover } from "../../../shared/ui/Popover";
import {
  RATE_LIMIT_MIN_REFETCH_MS,
  RATE_LIMIT_POLL_MS,
  type RateLimitProvider,
} from "../../providers/model/rateLimits";
import {
  getCachedRateLimits,
  loadRateLimits,
  useCachedRateLimits,
} from "../../providers/model/rateLimitsCache";
import { HARNESS_LABEL, HARNESS_TITLE, type HarnessId } from "../model/session";
import {
  runningTerminalChipLabel,
  type RunningTerminal,
} from "../../terminal/model/terminalTab";
import { MOD } from "../../../platform/tauri/platform";
import { UsageProviderChip, type UsageChipVariant } from "./UsageProviderChip";

const CLOCK_MS = 30_000;

/** Retry a usage read that found the OpenCode service still starting. */
const USAGE_RETRY_DELAYS_MS = [1_000, 3_000, 8_000];

export type UsageFooterSession = {
  id?: string;
  harness: HarnessId;
  model?: string;
  authRequired?: boolean;
};

export function UsageFooter({
  providers,
  session,
  terminals = [],
  terminalOpen = false,
  onToggleTerminal,
  onNewTerminal,
  onToggleProjectTerminal,
  projectTerminalActive = false,
  projectTerminalOpen = false,
  inset = false,
  pressureSlot,
}: {
  providers: RateLimitProvider[];
  session?: UsageFooterSession;
  terminals?: RunningTerminal[];
  terminalOpen?: boolean;
  onToggleTerminal?: (fileId: string) => void;
  onNewTerminal?: () => void;
  onToggleProjectTerminal?: () => void;
  projectTerminalActive?: boolean;
  projectTerminalOpen?: boolean;
  /** Sits on the inset layout's outer glass, below the card. */
  inset?: boolean;
  /** Receives the slot beside the terminal button for the pressure chip. */
  pressureSlot?: (element: HTMLSpanElement | null) => void;
}) {
  const { t } = useLocale();
  const opencode = useCachedRateLimits("opencode");
  const showUsage =
    providers.length === 0 ||
    (providers.includes("opencode") && opencode.status !== "unavailable");
  const showTerminals = terminals.length > 0;
  const showTerminalButton = Boolean(onNewTerminal || onToggleProjectTerminal);
  const terminalLabel = projectTerminalActive
    ? t("shell.usage.terminal")
    : `${t("shell.usage.new_terminal")} (${MOD}\`)`;
  const onTerminalClick = projectTerminalActive
    ? (onToggleProjectTerminal ?? onNewTerminal)
    : (onNewTerminal ?? onToggleProjectTerminal);
  const ariaLabel = showUsage
    ? t("shell.usage.provider_usage")
    : showTerminals || showTerminalButton
      ? t("shell.usage.terminals")
      : session
        ? t("shell.usage.session")
        : undefined;

  return (
    <footer
      aria-label={ariaLabel}
      // Inset: the card's edge above reads as part of the gap, so a little
      // room below keeps the chips optically centred. The pills line up with
      // the card's edges, which carry their own padding.
      className={`flex shrink-0 items-center gap-1.5 overflow-x-auto text-[11px] text-content/55${
        inset
          ? " inset-footer mr-1.5 h-[30px] pb-0.5"
          : " h-7 border-t border-stroke px-3"
      }`}
    >
      <UsageChips
        providers={providers}
        session={session}
        variant={inset ? "inset" : "footer"}
        fallback={
          session ? (
            <SessionChip
              key={session.id ?? session.harness}
              session={session}
              inset={inset}
            />
          ) : null
        }
      />
      {showTerminals || showTerminalButton || pressureSlot ? (
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {pressureSlot ? (
            <span
              ref={pressureSlot}
              className="flex items-center empty:hidden"
            />
          ) : null}
          {showTerminals ? (
            <RunningTerminalChip
              terminals={terminals}
              open={terminalOpen}
              onToggle={onToggleTerminal}
              inset={inset}
            />
          ) : showTerminalButton ? (
            <button
              type="button"
              className={`inline-flex h-5 shrink-0 items-center gap-1.5 whitespace-nowrap hover:bg-content/10 ${
                inset ? "rounded-full px-2" : "rounded-md px-1.5"
              } ${
                projectTerminalOpen
                  ? "text-accent"
                  : "text-content/40 hover:text-content"
              }`}
              aria-label={terminalLabel}
              aria-pressed={projectTerminalOpen}
              title={terminalLabel}
              onClick={onTerminalClick}
            >
              <Terminal className="size-3.5" strokeWidth={1.75} aria-hidden />
              <span>{t("shell.usage.terminal")}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </footer>
  );
}

/**
 * The usage chips and their refresh button, for the session footer
 * and anywhere else a conversation shows how much of its plan is left.
 * `accountPicker` off keeps the chips to usage alone, for a conversation
 * whose account is not switched from here. `variant` `composer` matches
 * the tool buttons under a Mono's composer instead of the footer.
 */
export function UsageChips({
  providers,
  fallback = null,
  variant = "footer",
}: {
  providers: RateLimitProvider[];
  session?: UsageFooterSession;
  /** Shown when there is no usage to show. */
  fallback?: ReactNode;
  variant?: UsageChipVariant;
}) {
  const wantOpencode = providers.includes("opencode");
  const now = useNow(CLOCK_MS);
  const opencode = useCachedRateLimits("opencode");
  const retryable = opencode.status === "unavailable" && !!opencode.retryable;
  const retryStep = useRef(0);

  // Returning from Settings or focusing the window reads the shared snapshot
  // without starting another provider request.
  useEffect(() => {
    if (wantOpencode) void loadRateLimits("opencode");
  }, [wantOpencode]);

  // Keep the footer fresh without a manual click: poll while visible, and
  // re-read when the window returns if the snapshot is already stale.
  useEffect(() => {
    if (!wantOpencode) return;
    const refreshIfStale = () => {
      if (document.visibilityState === "hidden") return;
      const cached = getCachedRateLimits("opencode");
      if (Date.now() - cached.updatedAt < RATE_LIMIT_MIN_REFETCH_MS) return;
      void loadRateLimits("opencode", "default", true);
    };
    const poll = window.setInterval(() => {
      if (document.visibilityState !== "hidden") {
        void loadRateLimits("opencode", "default", true);
      }
    }, RATE_LIMIT_POLL_MS);
    const onFocus = () => refreshIfStale();
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshIfStale();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [wantOpencode]);

  // A cold start can ask for usage before OpenCode's service is up. Retry a
  // transient disconnect instead of leaving the chip hidden until a restart.
  useEffect(() => {
    if (!wantOpencode) {
      retryStep.current = 0;
      return;
    }
    if (opencode.status === "ok") {
      retryStep.current = 0;
      return;
    }
    if (!retryable) return;
    const delay = USAGE_RETRY_DELAYS_MS[retryStep.current];
    if (delay == null) return;
    const timer = window.setTimeout(() => {
      retryStep.current += 1;
      void loadRateLimits("opencode", "default", true);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [wantOpencode, retryable, opencode.status, opencode.updatedAt]);

  const showOpencodeChip =
    wantOpencode && (opencode.status !== "unavailable" || retryable);
  const showUsage = showOpencodeChip;

  if (!showUsage) return <>{fallback}</>;
  return (
    <>
      {showOpencodeChip ? (
        <UsageProviderChip
          limits={opencode}
          now={now}
          variant={variant}
          onOpen={() => {
            // Opening the details is an explicit read: do not show a
            // five-minute-old snapshot when the dashboard is live.
            void loadRateLimits("opencode", "default", true);
          }}
        />
      ) : null}
    </>
  );
}

function SessionChip({
  session,
}: {
  session: UsageFooterSession;
  inset?: boolean;
}) {
  return (
    <span
      className="inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap"
      title={HARNESS_TITLE[session.harness]}
    >
      <HarnessIcon harness={session.harness} className="size-3 shrink-0" />
      <span>{HARNESS_LABEL[session.harness]}</span>
    </span>
  );
}

function RunningTerminalChip({
  terminals,
  open: panelOpen,
  onToggle,
  inset,
}: {
  terminals: RunningTerminal[];
  open: boolean;
  onToggle?: (fileId: string) => void;
  inset: boolean;
}) {
  const { t } = useLocale();
  const root = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const label = runningTerminalChipLabel(terminals);
  const many = terminals.length > 1;
  const title = terminals
    .map((terminal) =>
      t("shell.usage.terminal_in", {
        process: terminal.process,
        label: terminal.label,
      }),
    )
    .join("\n");
  const ariaLabel =
    terminals.length === 1
      ? panelOpen
        ? t("shell.usage.hide_terminal", { process: terminals[0]?.process })
        : t("shell.usage.show_terminal", { process: terminals[0]?.process })
      : panelOpen
        ? t("shell.usage.hide_terminals")
        : t("shell.usage.terminals_running", { count: terminals.length });

  const toggle = (fileId: string) => {
    setMenuOpen(false);
    onToggle?.(fileId);
  };

  return (
    <>
      <button
        ref={root}
        type="button"
        className={`inline-flex min-w-0 max-w-[16rem] items-center gap-1.5 whitespace-nowrap hover:bg-content/10 hover:text-content ${
          inset ? "h-5 rounded-full px-2" : "-mx-1 rounded-md px-1"
        }`}
        aria-label={ariaLabel}
        aria-pressed={panelOpen}
        aria-expanded={many && !panelOpen ? menuOpen : undefined}
        aria-haspopup={many && !panelOpen ? "menu" : undefined}
        title={title}
        onClick={() => {
          if (panelOpen || !many) {
            const target = terminals[0];
            if (target) toggle(target.id);
            return;
          }
          setMenuOpen((value) => !value);
        }}
      >
        <TerminalLiveMark />
        <span className="truncate font-mono text-[10px] tabular-nums">
          {label}
        </span>
      </button>
      <Popover
        open={menuOpen && many && !panelOpen}
        anchor={root}
        side="top"
        align="end"
        autoFocus
        onDismiss={() => setMenuOpen(false)}
        role="menu"
        aria-label={t("shell.usage.running_terminals")}
        className="min-w-[12rem] p-1"
      >
        {terminals.map((terminal) => (
          <button
            key={terminal.id}
            type="button"
            role="menuitem"
            className="flex h-7 w-full items-center gap-2 rounded-lg px-2 text-left text-[12px] leading-none text-content hover:bg-content/10"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => toggle(terminal.id)}
          >
            <span className="min-w-0 flex-1 truncate">
              {terminal.process}
            </span>
            <span className="max-w-[7rem] shrink-0 truncate text-[11px] text-content/40">
              {terminal.label}
            </span>
          </button>
        ))}
      </Popover>
    </>
  );
}

function TerminalLiveMark() {
  return (
    <span className="terminal-live shrink-0" aria-hidden>
      <span className="terminal-live-bar" />
      <span className="terminal-live-bar" />
      <span className="terminal-live-bar" />
    </span>
  );
}
