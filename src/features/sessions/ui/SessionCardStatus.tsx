import { openUrl } from "../../../platform/tauri/opener";
import { MOD } from "../../../platform/tauri/platform";
import type { Translate } from "../../../shared/lib/locale";
import {
  Archive,
  Check,
  CircleAlert,
  CircleDashed,
  CircleDot,
  GitPullRequest,
  Zap,
} from "../../../shared/ui/icons";
import type { LinkedWorkItem } from "../model/session";
import { OPERATOR_COMMAND } from "../model/operatorCommand";
import { ORCHESTRATOR_COMMAND } from "../model/orchestratorCommand";
import { MODE_COMMAND_STYLES } from "./modeCommands";
import { TerminalSpinner } from "./TerminalSpinner";

/** The card's state line, in priority order: approval, work, done, draft. */
export function SessionCardStatus({
  needsApproval,
  busy,
  done,
  draft,
  orchestrated,
  statusLabel,
  time,
  t,
}: {
  needsApproval: boolean;
  busy: boolean;
  done: boolean;
  draft: boolean;
  orchestrated: boolean;
  statusLabel?: string;
  time: string;
  t: Translate;
}) {
  const statusClass = needsApproval
    ? "text-amber-400"
    : busy
      ? "text-accent"
      : done
        ? "text-emerald-400"
        : draft
          ? "text-content/55"
          : "text-content/[0.52]";

  return (
    <span
      className={`flex shrink-0 items-center gap-1 text-[11px] tabular-nums ${statusClass}`}
    >
      {needsApproval ? (
        <>
          <CircleAlert aria-hidden className="size-3" strokeWidth={1.75} />
          <span>
            {orchestrated
              ? t("shell.sidebar.status.needs_input")
              : t("shell.sidebar.status.needs_approval")}
          </span>
        </>
      ) : busy ? (
        <>
          <TerminalSpinner className="inline-block w-3 select-none text-center text-[11px] leading-none text-accent" />
          <span>{t("shell.sidebar.status.working")}</span>
        </>
      ) : done ? (
        <>
          <Check aria-hidden className="size-3" strokeWidth={2.25} />
          <span>{t("shell.sidebar.status.done")}</span>
        </>
      ) : draft ? (
        <>
          <CircleDashed aria-hidden className="size-3" strokeWidth={1.75} />
          <span>{t("shell.sidebar.status.draft")}</span>
        </>
      ) : (
        <span>{statusLabel ?? time}</span>
      )}
    </span>
  );
}

/** A dot saying the linked issue or PR changed since the session saw it. */
export function SessionCardLinkedUpdateDot({
  kind,
  t,
}: {
  kind?: LinkedWorkItem["kind"];
  t: Translate;
}) {
  return (
    <span
      title={t("shell.sidebar.linked_updated", {
        kind: kind === "pr" ? "PR" : "issue",
      })}
      aria-label={t("shell.sidebar.linked_work_item_updated")}
      className="size-1.5 shrink-0 rounded-full bg-accent"
    />
  );
}

/** The linked issue or PR number, beside a linked update or on its own. */
export function SessionCardWorkItemBadge({
  item,
  dense,
  sessionId,
  onOpenWorkItem,
  t,
}: {
  item: LinkedWorkItem;
  dense: boolean;
  sessionId: string;
  onOpenWorkItem?: (item: LinkedWorkItem, sessionId: string) => void;
  t: Translate;
}) {
  const kind = item.kind === "pr" ? "PR" : "issue";
  return (
    <button
      type="button"
      data-no-drag
      data-tauri-drag-region="false"
      title={t("shell.sidebar.open_linked_mod", {
        kind,
        number: item.number,
        mod: MOD,
      })}
      aria-label={t("shell.sidebar.open_linked_aria", {
        kind,
        number: item.number,
      })}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.ctrlKey) {
          void openUrl(item.url).catch(() => undefined);
          return;
        }
        if (onOpenWorkItem) onOpenWorkItem(item, sessionId);
        else void openUrl(item.url).catch(() => undefined);
      }}
      onAuxClick={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        event.stopPropagation();
        void openUrl(item.url).catch(() => undefined);
      }}
      className="flex shrink-0 cursor-pointer items-center gap-0.5 rounded px-0.5 text-[11px] tabular-nums text-accent hover:underline"
    >
      {item.kind === "pr" ? (
        <GitPullRequest aria-hidden className="size-3" strokeWidth={1.75} />
      ) : (
        <CircleDot aria-hidden className="size-3" strokeWidth={1.75} />
      )}
      {dense ? null : <span>#{item.number}</span>}
    </button>
  );
}

/** The orchestrator or /operator mark on a dense row. */
export function SessionCardModeBadge({
  orchestrated,
  agentCount,
  startedCount,
  dense,
  nested,
  t,
}: {
  orchestrated: boolean;
  agentCount: number;
  startedCount: number;
  dense: boolean;
  nested: boolean;
  t: Translate;
}) {
  const modeStyle = orchestrated
    ? MODE_COMMAND_STYLES[ORCHESTRATOR_COMMAND.name]
    : startedCount > 0
      ? MODE_COMMAND_STYLES[OPERATOR_COMMAND.name]
      : undefined;
  if (!dense || nested || !modeStyle) return null;

  const modeLabel = orchestrated
    ? t("shell.sidebar.agent_badge", {
        count: agentCount,
        unit:
          agentCount === 1
            ? t("shell.sidebar.unit.agent")
            : t("shell.sidebar.unit.agents"),
      })
    : t("shell.sidebar.operator_badge", {
        count: startedCount,
        unit:
          startedCount === 1
            ? t("shell.sidebar.unit.session")
            : t("shell.sidebar.unit.sessions"),
      });

  return (
    <span
      role="img"
      title={modeLabel}
      aria-label={modeLabel}
      data-session-mode={orchestrated ? "orchestrator" : "operator"}
      className={`grid size-4 shrink-0 place-items-center ${modeStyle.className}`}
    >
      <modeStyle.Icon aria-hidden className="size-3" strokeWidth={1.75} />
    </span>
  );
}

/** The mark on a session an automation started. */
export function SessionCardAutomationIcon({
  variant,
  t,
}: {
  variant: "dense" | "footer";
  t: Translate;
}) {
  return (
    <span
      data-automation-icon
      role="img"
      title={t("shell.sidebar.started_by_automation")}
      aria-label={t("shell.sidebar.started_by_automation")}
      className={
        variant === "dense"
          ? "grid size-4 shrink-0 place-items-center text-amber-400"
          : "grid size-5 -mr-1 shrink-0 place-items-center text-amber-400"
      }
    >
      <Zap aria-hidden className="size-3" strokeWidth={1.75} />
    </span>
  );
}

/** Archive action revealed on hover, in the dense row or the meta row. */
export function SessionCardArchiveButton({
  variant,
  sessionId,
  archived,
  title,
  onArchive,
  t,
}: {
  variant: "dense" | "footer";
  sessionId: string;
  archived: boolean;
  title: string;
  onArchive: (sessionId: string, archived: boolean) => void;
  t: Translate;
}) {
  const label = archived
    ? t("shell.project.unarchive")
    : t("shell.project.archive");
  return (
    <button
      type="button"
      data-no-drag
      data-tauri-drag-region="false"
      title={label}
      aria-label={`${label} ${title}`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onArchive(sessionId, !archived);
      }}
      className={
        variant === "dense"
          ? "-mr-[3px] hidden size-5 place-items-center rounded-md text-content/50 hover:bg-content/10 hover:text-content group-focus-within:grid group-hover:grid"
          : "pointer-events-none grid size-5 place-items-center rounded-md text-content/50 opacity-0 hover:bg-content/10 hover:text-content group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100"
      }
    >
      <Archive aria-hidden className="size-3 shrink-0" strokeWidth={1.75} />
    </button>
  );
}
