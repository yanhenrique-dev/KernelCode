import { type ComponentProps, type ReactNode } from "react";

import {
  SidebarWorktreeSwitcher,
} from "../../features/source-control/ui/SidebarWorktreeSwitcher";
import { useLocale } from "../../shared/lib/locale";
import { WorkspaceTitleActions } from "./SidebarNavigation";

type SwitcherProps = ComponentProps<typeof SidebarWorktreeSwitcher>;

type Props = {
  inset: boolean;
  cwd: string;
  headerProject?: SwitcherProps["project"];
  remoteProject: boolean;
  worktreeTabStats?: SwitcherProps["tabStats"];
  onSelectWorkspace?: SwitcherProps["onSelect"];
  workspaceSwitchPending?: boolean;
  workspaceSwitchError?: string;
  projectLabel?: string;
  onGoToFile?: () => void;
  projectMenu?: ReactNode;
  setSlideRef: (element: HTMLDivElement | null) => void;
};

/** The project/worktree switcher row above the session list. */
export function SidebarWorkspaceHeader({
  inset,
  cwd,
  headerProject,
  remoteProject,
  worktreeTabStats,
  onSelectWorkspace,
  workspaceSwitchPending,
  workspaceSwitchError,
  projectLabel,
  onGoToFile,
  projectMenu,
  setSlideRef,
}: Props) {
  const { t } = useLocale();
  return (
    <div
      ref={setSlideRef}
      // Inset, it sits just under the title bar, so it keeps less above the
      // project button than below it, and its search icon lines up with the
      // sessions' filter and times.
      className={`flex shrink-0 select-none items-center gap-1 pl-3${
        inset ? " h-[39px] pb-px pr-3" : " h-10 border-b border-stroke pr-1.5"
      }`}
      data-tauri-drag-region="deep"
    >
      <div className="flex min-w-0 flex-1 items-center">
        {(headerProject || !remoteProject) && cwd && cwd !== "~" ? (
          <SidebarWorktreeSwitcher
            worktrees={!remoteProject}
            cwd={cwd}
            tabStats={worktreeTabStats}
            onSelect={onSelectWorkspace}
            pending={workspaceSwitchPending}
            switchError={workspaceSwitchError}
            project={headerProject}
          />
        ) : (
          <span className="min-w-0 truncate text-sm font-medium leading-tight">
            {projectLabel || t("ws.title")}
          </span>
        )}
      </div>
      <WorkspaceTitleActions onSearch={onGoToFile} />
      {projectMenu}
    </div>
  );
}
