import type { ComponentProps } from "react";

import { LiveAgentsPreview } from "../../features/sessions/ui/LiveAgentsPreview";
import { MOD } from "../../platform/tauri/platform";
import { useLocale } from "../../shared/lib/locale";
import { Settings } from "../../shared/ui/icons";
import { ProjectSpacesBar } from "./SidebarProjectSpaces";
import { SidebarUpdateFooter } from "./SidebarUpdate";
import { RailAction } from "./RailAction";

type LivePreview = ComponentProps<typeof LiveAgentsPreview>;
type UpdateFooter = ComponentProps<typeof SidebarUpdateFooter>;
type SpacesBar = ComponentProps<typeof ProjectSpacesBar>;

type Props = {
  show: boolean;
  liveAgents: LivePreview["agents"];
  activeSessionId?: LivePreview["activeSessionId"];
  onSelectAgent: LivePreview["onSelect"];
  compactRailVisible: boolean;
  updateNotice: UpdateFooter["update"];
  onOpenWhatsNew: UpdateFooter["onOpenWhatsNew"];
  onDismissUpdate: UpdateFooter["onDismissUpdate"];
  inset: boolean;
  inProject: boolean;
  compactProjectRail: boolean;
  onOpenSettings?: () => void;
  spaces: {
    projects: SpacesBar["projects"];
    cwd: SpacesBar["cwd"];
    busyProjectPaths: SpacesBar["busyProjectPaths"];
    onSelectProject: SpacesBar["onSelectProject"];
    onProjectContextMenu: SpacesBar["onProjectContextMenu"];
  } | null;
};

/** The sidebar's lower edge: live agents, update notice, settings and project spaces. */
export function SidebarFooter({
  show,
  liveAgents,
  activeSessionId,
  onSelectAgent,
  compactRailVisible,
  updateNotice,
  onOpenWhatsNew,
  onDismissUpdate,
  inset,
  inProject,
  compactProjectRail,
  onOpenSettings,
  spaces,
}: Props) {
  const { t } = useLocale();
  return (
    <>
      {show ? (
        <>
          <LiveAgentsPreview
            agents={liveAgents}
            activeSessionId={activeSessionId}
            onSelect={onSelectAgent}
            bottomSpacing={compactRailVisible}
          />
          <SidebarUpdateFooter
            update={updateNotice}
            onOpenWhatsNew={onOpenWhatsNew}
            onDismissUpdate={onDismissUpdate}
          />
          <div className="flex shrink-0 flex-col gap-px p-2 empty:hidden">
            {/* Without a project, the inset header has no Settings menu. */}
            {(inset ? !inProject : !compactProjectRail) ? (
              <RailAction
                label={t("shell.title.settings")}
                icon={Settings}
                onClick={onOpenSettings}
                ariaLabel={t("project.rail.settings_keys", { keys: `${MOD},` })}
              />
            ) : null}
          </div>
        </>
      ) : null}
      {spaces ? (
        <ProjectSpacesBar
          projects={spaces.projects}
          cwd={spaces.cwd}
          busyProjectPaths={spaces.busyProjectPaths}
          onSelectProject={spaces.onSelectProject}
          onProjectContextMenu={spaces.onProjectContextMenu}
        />
      ) : null}
    </>
  );
}
