import {
  GitBranch,
  Inbox,
  Plus,
  Search,
  Settings,
  StickyNote,
} from "../../shared/ui/icons";
import { useLocale } from "../../shared/lib/locale";
import { IconButton } from "../../shared/ui/IconButton";
import { WindowControls } from "../../platform/tauri/WindowControls";
import { MOD, SHIFT } from "../../platform/tauri/platform";
import { ProjectMascot } from "../../features/projects/ui/ProjectMascot";
import {
  MONO_STATUS_KEYS,
  type MonoLook,
  type MonoState,
} from "../../features/monos/model/mono";
import { MonoViewActions } from "./titleBarControls";
import { titleBarTrailingActions } from "./titleBarActions";

type Mono = { look: MonoLook; state: MonoState };

export type TitleBarTrailingProps = {
  inset: boolean;
  mono?: Mono;
  monoOverviewOpen: boolean;
  onToggleMonoOverview?: () => void;
  onOpenMonoSettings?: () => void;
  projectless: boolean;
  railClosed: boolean;
  sessionSidebarOpen: boolean;
  rightPanelOpen: boolean;
  rightPanelDot: boolean;
  rightPanelUnavailable: boolean;
  onToggleRightPanel?: () => void;
  onOpenInbox?: () => void;
  onOpenNotes?: () => void;
  onOpenSettings?: () => void;
  onGoToFile?: () => void;
  onNewSession?: () => void;
  hideWindowControls?: boolean;
};

/** The title bar's trailing actions, from the project tools to the window
    controls, in their fixed visual order. */
export function TitleBarTrailing({
  inset,
  mono,
  monoOverviewOpen,
  onToggleMonoOverview,
  onOpenMonoSettings,
  projectless,
  railClosed,
  sessionSidebarOpen,
  rightPanelOpen,
  rightPanelDot,
  rightPanelUnavailable,
  onToggleRightPanel,
  onOpenInbox,
  onOpenNotes,
  onOpenSettings,
  onGoToFile,
  onNewSession,
  hideWindowControls = false,
}: TitleBarTrailingProps) {
  const { t } = useLocale();
  const showRightPanelToggle = inset && Boolean(onToggleRightPanel);
  const showTrailingActions =
    !inset &&
    !mono &&
    projectless &&
    railClosed &&
    Boolean(onOpenInbox || onOpenNotes || onOpenSettings);
  const trailingActions = titleBarTrailingActions({
    inset,
    mono: !!mono,
    projectless,
    railClosed,
    sessionSidebarOpen,
  });
  // A Mono's own overview holds its changes; app views have none beside them.
  const rightPanelOff = !!mono || rightPanelUnavailable;
  const changesDot = rightPanelDot && !rightPanelOff;

  return (
    <div className="flex h-full shrink-0 items-stretch">
      {showRightPanelToggle ? (
        // Clear of the window's right edge, like the traffic lights' inset
        // on the left.
        <div className="flex items-center pl-1.5 pr-3">
          <IconButton
            label={
              changesDot
                ? t("shell.titlebar.toggle_right_sidebar_keys", {
                    keys: `${MOD}${SHIFT}B, ${t("shell.project.uncommitted")}`,
                  })
                : t("shell.titlebar.toggle_right_sidebar_keys", {
                    keys: `${MOD}${SHIFT}B`,
                  })
            }
            active={rightPanelOpen && !rightPanelOff}
            disabled={rightPanelOff}
            onClick={onToggleRightPanel}
          >
            <span className="relative grid">
              <GitBranch
                className={`size-3.5 ${changesDot ? "overview-tab-icon-with-dot" : ""}`}
                strokeWidth={1.75}
              />
              {changesDot ? (
                <span
                  aria-hidden
                  className="absolute -top-[2px] -right-[2px] size-1.5 rounded-full bg-accent"
                />
              ) : null}
            </span>
          </IconButton>
        </div>
      ) : null}
      {mono && (onToggleMonoOverview || onOpenMonoSettings) ? (
        <MonoViewActions
          name={mono.look.name}
          overviewOpen={monoOverviewOpen}
          onToggleOverview={onToggleMonoOverview}
          onOpenSettings={onOpenMonoSettings}
          className="px-3"
        />
      ) : null}
      {showTrailingActions ? (
        <div className="flex items-center gap-0.5 px-2">
          {projectless && railClosed && onOpenInbox ? (
            <IconButton label={t("shell.title.inbox")} onClick={onOpenInbox}>
              <Inbox className="size-3.5" strokeWidth={1.75} />
            </IconButton>
          ) : null}
          {projectless && railClosed && onOpenNotes ? (
            <IconButton label={t("shell.title.notes")} onClick={onOpenNotes}>
              <StickyNote className="size-3.5" strokeWidth={1.75} />
            </IconButton>
          ) : null}
          {railClosed && projectless && onOpenSettings ? (
            <IconButton
              label={t("project.rail.settings_keys", { keys: `${MOD},` })}
              onClick={onOpenSettings}
            >
              <Settings className="size-3.5" strokeWidth={1.75} />
            </IconButton>
          ) : null}
        </div>
      ) : null}
      {trailingActions.showGoToFile && onGoToFile ? (
        // Sidebar closed: the chip row is away, so Go to File lives here,
        // like the 0.6.0 line. items-center offsets the icons' plate rows
        // against the window controls under an items-stretch parent.
        <div className="flex items-center px-2">
          <IconButton
            label={`${t("shell.title.go_to_file")} (${MOD}P)`}
            onClick={onGoToFile}
          >
            <Search className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        </div>
      ) : null}
      {trailingActions.showNewSession && onNewSession ? (
        // The chip row no longer carries the + : a named session button
        // sits at the title bar's right edge, before the window controls.
        <div className="flex items-center px-2">
          <IconButton
            label={`${t("shell.title.new_session")} (${MOD}T)`}
            onClick={onNewSession}
          >
            <Plus className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        </div>
      ) : null}
      {!hideWindowControls ? <WindowControls /> : null}
    </div>
  );
}

/** In a Mono's view the title bar names it and shows its status. */
export function MonoTitle({ look, state }: Mono) {
  const { t } = useLocale();
  return (
    <div
      data-mono-title
      className="flex min-w-0 flex-1 items-center gap-2 px-4"
    >
      <ProjectMascot
        project={look.name}
        name={look.mascot}
        color={look.color}
        active={state.status === "working"}
        className="size-4 shrink-0"
      />
      <span className="min-w-0 truncate text-[13px] font-medium text-content">
        {look.name}
      </span>
      <span
        data-mono-status={state.status}
        className={`shrink-0 text-[12px] ${
          state.status === "needs-you" ? "text-accent" : "text-content/45"
        }`}
      >
        {t(MONO_STATUS_KEYS[state.status])}
      </span>
    </div>
  );
}
