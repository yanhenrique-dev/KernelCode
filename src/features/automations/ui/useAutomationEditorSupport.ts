import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  AZUREDEVOPS_CHANGE_EVENT,
  azureDevOpsConnected,
} from "../../inbox/model/azureDevOps";
import { githubStatus } from "../../inbox/model/githubTasks";
import { GITLAB_CHANGE_EVENT, gitlabConnected } from "../../inbox/model/gitlab";
import { JIRA_CHANGE_EVENT, jiraConnected } from "../../inbox/model/jira";
import { LINEAR_CHANGE_EVENT, linearConnected } from "../../inbox/model/linear";
import {
  loadSessionFolders,
  subscribeSessionFolders,
} from "../../sessions/model/sessionFolders";
import {
  loadModelControls,
  subscribeModelControls,
} from "../../settings/model/settings";

/**
 * Provider status for the trigger picker. GitHub has no change event today, so
 * it is only refreshed when the editor mounts, like the original inline load.
 */
export function useAutomationProviderConnections() {
  const [providerConnected, setProviderConnected] = useState({
    github: false,
    linear: false,
    jira: false,
    gitlab: false,
    azuredevops: false,
  });
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void Promise.all([
        githubStatus()
          .then((status) => status.connected)
          .catch(() => false),
        linearConnected()
          .then((status) => status.connected)
          .catch(() => false),
        jiraConnected()
          .then((status) => status.connected)
          .catch(() => false),
        gitlabConnected()
          .then((status) => status.connected)
          .catch(() => false),
        azureDevOpsConnected()
          .then((status) => status.connected)
          .catch(() => false),
      ]).then(([github, linear, jira, gitlab, azuredevops]) => {
        if (!cancelled) {
          setProviderConnected({ github, linear, jira, gitlab, azuredevops });
        }
      });
    };
    load();
    window.addEventListener(LINEAR_CHANGE_EVENT, load);
    window.addEventListener(JIRA_CHANGE_EVENT, load);
    window.addEventListener(GITLAB_CHANGE_EVENT, load);
    window.addEventListener(AZUREDEVOPS_CHANGE_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(LINEAR_CHANGE_EVENT, load);
      window.removeEventListener(JIRA_CHANGE_EVENT, load);
      window.removeEventListener(GITLAB_CHANGE_EVENT, load);
      window.removeEventListener(AZUREDEVOPS_CHANGE_EVENT, load);
    };
  }, []);
  return providerConnected;
}

export function useAutomationControlsBeside() {
  return (
    useSyncExternalStore(subscribeModelControls, loadModelControls) === "beside"
  );
}

export type AutomationSessionFolderOption = {
  value: string;
  label: string;
  keywords?: string;
};

export function useAutomationSessionFolderOptions(
  cwd: string,
  sessionFolderId: string,
): AutomationSessionFolderOption[] {
  const { t } = useLocale();
  const [sessionFolders, setSessionFolders] = useState(() =>
    loadSessionFolders(cwd),
  );
  useEffect(() => {
    setSessionFolders(loadSessionFolders(cwd));
    return subscribeSessionFolders(cwd, () => {
      setSessionFolders(loadSessionFolders(cwd));
    });
  }, [cwd]);
  return useMemo(() => {
    const options: AutomationSessionFolderOption[] = [
      { value: "", label: t("model.variant.none") },
      ...sessionFolders.map((folder) => ({
        value: folder.id,
        label: folder.name,
        keywords: folder.name,
      })),
    ];
    if (
      sessionFolderId &&
      !sessionFolders.some((folder) => folder.id === sessionFolderId)
    ) {
      options.push({
        value: sessionFolderId,
        label: t("automations.folder_removed"),
        keywords: sessionFolderId,
      });
    }
    return options;
  }, [sessionFolderId, sessionFolders, t]);
}
