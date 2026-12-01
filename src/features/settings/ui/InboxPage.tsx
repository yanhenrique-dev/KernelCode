import { useContext } from "react";
import { ProjectNotificationSettings } from "../../notifications/ui/ProjectNotificationSettings";
import type { RecentProject } from "../../projects/model/recents";
import { InboxPageProviderGroups } from "./InboxPageProviderGroups";
import { RevealedSetting, settingDomId } from "./settingsContext";

export function InboxPage({
  cwd,
  recents,
  notificationProjectPath,
  notificationSettingsRequest,
}: {
  cwd: string;
  recents?: RecentProject[];
  notificationProjectPath?: string | null;
  notificationSettingsRequest?: number;
}) {
  const revealed = useContext(RevealedSetting);
  return (
    <>
      <div
        id={settingDomId("project-notifications")}
        data-setting-id="project-notifications"
      >
        <ProjectNotificationSettings
          cwd={cwd}
          recents={recents}
          notificationProjectPath={notificationProjectPath}
          notificationSettingsRequest={notificationSettingsRequest}
          highlighted={revealed === "project-notifications"}
        />
      </div>
      <InboxPageProviderGroups />
    </>
  );
}
