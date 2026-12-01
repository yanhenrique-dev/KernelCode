import { useLocale } from "../../../shared/lib/locale";
import { InboxProviderMark } from "../../inbox/ui/InboxProviderMark";
import { Group } from "./controls";
import { InboxPageAzureDevOpsSettings } from "./InboxPageAzureDevOpsSettings";
import { InboxPageGithubSettings } from "./InboxPageGithubSettings";
import { InboxPageGitlabSettings } from "./InboxPageGitlabSettings";
import { InboxPageLinearSettings } from "./InboxPageLinearSettings";
import { JiraSettings } from "./JiraSettings";

export function InboxPageProviderGroups() {
  const { t } = useLocale();
  return (
    <>
      <Group
        id="github"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="github" className="size-4 shrink-0" />
            GitHub
          </span>
        }
        description={t("settings.inbox.github.description")}
      >
        <InboxPageGithubSettings />
      </Group>

      <Group
        id="gitlab"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="gitlab" className="size-4 shrink-0" />
            GitLab
          </span>
        }
        description={t("settings.inbox.gitlab.description")}
      >
        <InboxPageGitlabSettings />
      </Group>

      <Group
        id="azuredevops"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark
              provider="azuredevops"
              className="size-4 shrink-0"
            />
            ADO
          </span>
        }
        description={t("settings.inbox.azuredevops.description")}
      >
        <InboxPageAzureDevOpsSettings />
      </Group>

      <Group
        id="jira"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="jira" className="size-4 shrink-0" />
            Jira
          </span>
        }
        description={t("settings.inbox.jira.description")}
      >
        <JiraSettings />
      </Group>

      <Group
        id="linear"
        title={
          <span className="flex items-center gap-2">
            <InboxProviderMark provider="linear" className="size-4 shrink-0" />
            Linear
          </span>
        }
        description={t("settings.inbox.linear.description")}
      >
        <InboxPageLinearSettings />
      </Group>
    </>
  );
}
