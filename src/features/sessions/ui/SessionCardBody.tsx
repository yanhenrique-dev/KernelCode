import { useLocale } from "../../../shared/lib/locale";
import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleDashed,
  Folder,
  GitBranch,
  Pin,
} from "../../../shared/ui/icons";
import { ParticleText } from "../../../shared/ui/ParticleText";
import { OrchestrationSidebarAgents } from "../../orchestration/ui/OrchestrationSidebarAgents";
import type { SessionSummary } from "../data/sessionStore";
import { HarnessIcon } from "./HarnessIcon";
import { SessionCardOrchestrationBadge } from "./SessionCardOrchestration";
import {
  SessionCardArchiveButton,
  SessionCardAutomationIcon,
  SessionCardLinkedUpdateDot,
  SessionCardModeBadge,
  SessionCardWorkItemBadge,
} from "./SessionCardStatus";
import { TerminalSpinner } from "./TerminalSpinner";
import type {
  SessionCardBodyActions,
  SessionCardView,
} from "./sessionCardProps";

/**
 * The selectable card interior: one dense row, or a model header over the
 * title, followed by the card's meta line. The drag surface and preview stay
 * in `SessionCard`.
 */
export function SessionCardBody({
  session,
  view,
  actions,
}: {
  session: SessionSummary;
  view: SessionCardView;
  actions: SessionCardBodyActions;
}) {
  const { t } = useLocale();
  const linkedUpdateDot = view.linkedUpdate ? (
    <SessionCardLinkedUpdateDot kind={session.linkedWorkItem?.kind} t={t} />
  ) : null;
  const workItemBadge = session.linkedWorkItem ? (
    <SessionCardWorkItemBadge
      item={session.linkedWorkItem}
      dense={view.dense}
      sessionId={session.id}
      onOpenWorkItem={actions.onOpenWorkItem}
      t={t}
    />
  ) : null;
  const modeBadge = (
    <SessionCardModeBadge
      orchestrated={!!session.orchestration}
      agentCount={session.orchestration?.tasks.length ?? 0}
      startedCount={view.startedCount}
      dense={view.dense}
      nested={view.nested}
      t={t}
    />
  );

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        aria-current={view.isActive ? "true" : undefined}
        aria-pressed={view.isSelected}
        data-session-select={session.id}
        aria-describedby={
          view.dense && view.previewOpen ? view.previewId : undefined
        }
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible"))
            actions.onShowPreview();
        }}
        onBlur={actions.onClosePreview}
        onKeyDown={actions.onKeyDown}
        onMouseDown={(event) => {
          if (event.button !== 0) return;
          // Shift-click can trigger :focus-visible. Mouse selection should
          // only highlight the card; Tab can still focus this button.
          event.preventDefault();
          // Clear prior focus too, so shortcuts cannot target another card.
          const focused = event.currentTarget.ownerDocument.activeElement;
          if (focused instanceof HTMLElement) focused.blur();
        }}
        className="rounded-sm outline-none focus-visible:ring-1 focus-visible:ring-accent/50"
      >
        {view.dense ? (
          <span
            className={`relative flex min-w-0 items-center ${
              view.nested ? "h-5 gap-1.5" : "h-6 gap-2"
            }`}
          >
            {/* A collapsed orchestrator or /operator thread shows a
                chevron in its mark's place on hover: selecting it opens
                the rail below. */}
            {view.expandable ? (
              <span className="hidden size-4 shrink-0 place-items-center text-content/60 group-hover:grid">
                <ChevronDown
                  aria-hidden
                  className="size-3.5"
                  strokeWidth={1.75}
                />
              </span>
            ) : null}
            {/* A working session spins in place of its provider's mark,
                then shows a check until it is seen. */}
            {view.busy ? (
              <span
                className={`grid size-4 shrink-0 place-items-center${view.markHover}`}
              >
                <TerminalSpinner
                  aria-label={t("shell.sidebar.status.working")}
                  className="inline-block w-3.5 select-none text-center text-[11px] leading-none text-accent"
                />
              </span>
            ) : view.done ? (
              <span
                className={`grid size-4 shrink-0 place-items-center${view.markHover}`}
              >
                <Check
                  role="img"
                  aria-label={t("shell.sidebar.status.done")}
                  className="size-3.5 text-emerald-400"
                  strokeWidth={2.25}
                />
              </span>
            ) : (
              <HarnessIcon
                harness={session.harness}
                className={`${view.nested ? "size-3.5" : "size-4"} shrink-0${view.markHover}`}
              />
            )}
            {session.pinned ? (
              <Pin
                className="-mx-0.5 size-3.5 shrink-0 text-content/45"
                strokeWidth={1.75}
              />
            ) : null}
            <ParticleText
              text={view.title}
              className={`line-clamp-1 min-w-0 flex-1 leading-tight ${
                view.nested
                  ? `text-[13px] ${
                      view.isActive || view.isSelected
                        ? "text-content"
                        : "text-content/55 group-hover:text-content/80"
                    }`
                  : "text-sm font-medium text-content"
              }`}
            />
            <span className="flex shrink-0 items-center gap-1">
              {linkedUpdateDot}
              {workItemBadge}
              {modeBadge}
              {session.automationId ? (
                <SessionCardAutomationIcon variant="dense" t={t} />
              ) : null}
              {actions.onArchive ? (
                <SessionCardArchiveButton
                  variant="dense"
                  sessionId={session.id}
                  archived={!!session.archived}
                  title={view.title}
                  onArchive={actions.onArchive}
                  t={t}
                />
              ) : null}
              {/* A state worth noticing takes the time's place, as an icon
                  so the row keeps its alignment. */}
              <span
                className={`flex items-center text-[11px] tabular-nums text-content/50 ${
                  actions.onArchive
                    ? "group-focus-within:hidden group-hover:hidden"
                    : ""
                }`}
              >
                {view.needsApproval ? (
                  <CircleAlert
                    role="img"
                    aria-label={
                      session.orchestration
                        ? t("shell.sidebar.status.needs_input")
                        : t("shell.sidebar.status.needs_approval")
                    }
                    className="size-3.5 text-amber-400"
                    strokeWidth={1.75}
                  />
                ) : view.draft ? (
                  <CircleDashed
                    role="img"
                    aria-label={t("shell.sidebar.status.draft")}
                    className="size-3.5"
                    strokeWidth={1.75}
                  />
                ) : (
                  (view.statusLabel ?? view.time)
                )}
              </span>
            </span>
          </span>
        ) : null}
        {!view.dense && view.headerRow ? (
          <span className="relative flex items-center gap-2">
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <HarnessIcon
                harness={session.harness}
                className="size-3.5 shrink-0"
              />
              <span className="min-w-0 truncate text-[11px] text-content/[0.56]">
                {view.model}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {linkedUpdateDot}
              {view.status}
            </span>
          </span>
        ) : null}
        {view.dense ? null : (
          <span
            className={`relative flex min-w-0 items-center gap-1.5 ${
              view.headerRow ? "mt-1" : ""
            }`}
          >
            {session.pinned ? (
              <Pin
                className="size-3 shrink-0 text-content/45"
                strokeWidth={1.75}
              />
            ) : null}
            <ParticleText
              text={view.title}
              className="line-clamp-1 text-[13px] font-semibold leading-[1.3] text-content"
            />
            {view.headerRow ? null : (
              <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-2">
                {linkedUpdateDot}
                {view.status}
              </span>
            )}
          </span>
        )}
      </div>
      {view.orchestrationExpanded && !view.dense ? (
        <OrchestrationSidebarAgents
          leadId={session.id}
          summary={session.orchestration!}
        />
      ) : null}
      {view.dense ? null : (
        <span className="relative mt-1 flex items-center gap-2">
          {view.project && !view.gitLabel ? (
            <span
              className="flex min-w-0 flex-1 items-center gap-1 text-[11px] text-content/[0.52]"
              title={session.cwd}
            >
              <Folder
                aria-hidden
                className="size-3 shrink-0"
                strokeWidth={1.75}
              />
              <span className="min-w-0 truncate">{view.project}</span>
            </span>
          ) : view.gitLabel ? (
            <span
              className="flex min-w-0 flex-1 items-center gap-1 text-[11px] text-content/[0.52]"
              title={
                session.worktreeCwd
                  ? `${view.gitLabel}\n${session.worktreeCwd}`
                  : view.gitLabel
              }
            >
              <GitBranch
                aria-hidden
                className="size-3 shrink-0"
                strokeWidth={1.75}
              />
              <span className="min-w-0 truncate">
                {view.project
                  ? `${view.project} · ${view.gitLabel}`
                  : view.gitLabel}
              </span>
            </span>
          ) : (
            <span className="min-w-0 flex-1" />
          )}
          <span className="relative flex shrink-0 items-center gap-px">
            {/* Just the provider's mark; the model's name slides out beside
                it while the card is hovered or focused. */}
            {view.modelInFooter && view.model ? (
              <span
                title={view.model}
                className="flex min-w-0 items-center text-[11px] text-content/50"
              >
                <span className="max-w-0 truncate pr-0 opacity-0 transition-[max-width,opacity,padding] duration-200 ease-out group-focus-within:max-w-32 group-focus-within:pr-1.5 group-focus-within:opacity-100 group-hover:max-w-32 group-hover:pr-1.5 group-hover:opacity-100 motion-reduce:transition-none">
                  {view.model}
                </span>
                <HarnessIcon
                  harness={session.harness}
                  className="size-3.5 shrink-0"
                />
              </span>
            ) : null}
            {actions.onArchive ? (
              <SessionCardArchiveButton
                variant="footer"
                sessionId={session.id}
                archived={!!session.archived}
                title={view.title}
                onArchive={actions.onArchive}
                t={t}
              />
            ) : null}
            {workItemBadge}
            {session.automationId ? (
              <SessionCardAutomationIcon variant="footer" t={t} />
            ) : null}
            {session.orchestration ? (
              <SessionCardOrchestrationBadge
                sessionId={session.id}
                summary={session.orchestration}
                onSelect={actions.onSelect}
                t={t}
              />
            ) : null}
          </span>
        </span>
      )}
    </>
  );
}
