import { DashboardSquare, PanelLeft } from "../../shared/ui/icons";
import type { RecentProject } from "../../features/projects/model/recents";
import { CwdPicker } from "../../features/projects/ui/CwdPicker";
import { useLocale } from "../../shared/lib/locale";
import { IconButton } from "../../shared/ui/IconButton";
import { MOD, SHIFT } from "../../platform/tauri/platform";
import { DevModeIcon, TabVisitNav } from "./titleBarControls";

export type TitleBarLeadProps = {
  inset: boolean;
  projectless: boolean;
  showProjectButton: boolean;
  railClosed: boolean;
  sessionSidebarOpen: boolean;
  cwd: string;
  recents?: RecentProject[];
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onToggleSidebar: () => void;
  onToggleSessionSidebar?: () => void;
  onSelectProject?: (path: string) => void;
  onNewTerminal?: () => void;
};

/** Everything before the tab strip: inset navigation, the rail toggle and
    the project picker when no project owns a sidebar. */
export function TitleBarLead({
  inset,
  projectless,
  showProjectButton,
  railClosed,
  sessionSidebarOpen,
  cwd,
  recents = [],
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  onToggleSidebar,
  onToggleSessionSidebar,
  onSelectProject,
  onNewTerminal,
}: TitleBarLeadProps) {
  const { t } = useLocale();

  return (
    <>
      {inset ? (
        <div
          data-inset-title-nav
          // As wide as the open rail, so the tabs start over the card.
          // Closed, the tab strip's own inset is gap enough after the arrows.
          className={`flex shrink-0 items-center${sessionSidebarOpen ? " pr-1.5" : ""}`}
          style={{ minWidth: "var(--inset-rail-width, 0px)" }}
        >
          <div
            // Center the toggle over the sidebar's project icon.
            className="w-2.5 shrink-0"
          />
          {onToggleSessionSidebar ? (
            // Hovering the toggle peeks a collapsed sidebar out.
            <span data-sidebar-peek-trigger className="flex">
              <IconButton
                label={t("shell.titlebar.toggle_sidebar_keys", {
                  keys: `${MOD}B`,
                })}
                onClick={onToggleSessionSidebar}
              >
                <PanelLeft className="size-3.5" strokeWidth={1.75} />
              </IconButton>
            </span>
          ) : null}
          <DevModeIcon />
          {/* History sits at the rail's far edge and follows it as the
              sidebar resizes. */}
          <div className="flex-1" />
          <TabVisitNav
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            onGoBack={onGoBack}
            onGoForward={onGoForward}
          />
        </div>
      ) : null}
      {/* Both the rail and the sidebar step aside without a project, so the
          title bar takes over the rail toggle. */}
      {projectless && railClosed && !inset ? (
        <div className="flex shrink-0 items-center px-1.5">
          <IconButton
            label={t("shell.titlebar.toggle_sidebar_keys", {
              keys: `${MOD}B`,
            })}
            onClick={onToggleSidebar}
          >
            <PanelLeft className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        </div>
      ) : null}
      {!inset &&
      !sessionSidebarOpen &&
      !projectless &&
      onToggleSessionSidebar ? (
        <div className="flex shrink-0 items-center px-1.5">
          <IconButton
            label={t("shell.titlebar.toggle_session_sidebar_keys", {
              keys: `${MOD}${SHIFT}B`,
            })}
            onClick={onToggleSessionSidebar}
          >
            <DashboardSquare className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        </div>
      ) : null}
      {showProjectButton && onSelectProject ? (
        <CwdPicker
          cwd={cwd}
          recents={recents}
          placement="below"
          onCwdChange={onSelectProject}
          onNewTerminal={onNewTerminal}
          buttonClassName="flex h-full min-w-0 max-w-64 shrink items-center gap-2 px-6 text-left text-sm font-medium leading-tight"
        >
          <span className="min-w-0 truncate text-content/50">
            {t("shell.title.no_project")}
          </span>
        </CwdPicker>
      ) : null}
    </>
  );
}
