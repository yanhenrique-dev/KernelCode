import type { SettingsEntry } from "./catalogTypes";

/** Rows on the Connections, Worktrees, Inbox and Archive pages. */
export const CONNECTIONS_ENTRIES: SettingsEntry[] = [
  {
    id: "remote-machines",
    section: "connections",
    label: "Your machines",
    labelKey: "settings.connections.machines.label",
    keywords: "ssh remote connect host server environment",
  },
];

export const WORKTREES_ENTRIES: SettingsEntry[] = [
  {
    id: "project-worktrees",
    section: "worktrees",
    label: "Project worktrees",
    labelKey: "settings.worktrees.project.label",
    keywords: "git branch working copy create delete manage",
  },
];

export const INBOX_ENTRIES: SettingsEntry[] = [
  {
    id: "project-notifications",
    section: "inbox",
    label: "Project notifications",
    labelKey: "notifications.project_title",
    keywords: "mute resume sounds banners reminders categories",
  },
  {
    id: "github",
    section: "inbox",
    label: "GitHub",
    keywords: "gh cli connect pull request sign in",
  },
  {
    id: "gitlab",
    section: "inbox",
    label: "GitLab",
    keywords: "token self-managed merge request connect",
  },
  {
    id: "azuredevops",
    section: "inbox",
    label: "ADO",
    keywords: "azure devops boards repos pull request pat organization connect",
  },
  {
    id: "jira",
    section: "inbox",
    label: "Jira",
    keywords: "atlassian cloud site email api token issues projects connect",
  },
  {
    id: "linear",
    section: "inbox",
    label: "Linear",
    keywords: "api key issues teams connect",
  },
];

export const ARCHIVE_ENTRIES: SettingsEntry[] = [
  {
    id: "show-archived",
    section: "archive",
    label: "Show archived in the sidebar",
    labelKey: "settings.archive.show_archived.label",
    keywords: "hidden conversations list",
  },
];
