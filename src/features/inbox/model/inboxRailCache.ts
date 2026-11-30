import type { RecentProject } from "../../projects/model/recents";
import {
  inboxFetchState,
  loadInboxFilters,
  pruneInboxFilters,
} from "./inboxFilters";
import { inboxProjectsForRail, peekInboxList } from "./githubTasks";
import { loadHiddenLinearTeamIds } from "./linear";
import { loadHiddenJiraProjectIds } from "./jira";

/** Cached first read for the rail, so opening Inbox skips a loading screen. */
export function peekInboxForRail(recents: RecentProject[], cwd: string) {
  const projects = inboxProjectsForRail(recents, cwd);
  const filters = pruneInboxFilters(
    loadInboxFilters(),
    projects.map((project) => project.path),
  );
  return peekInboxList(projects, {
    assignedToMe: filters.assignedToMe,
    state: inboxFetchState(filters),
    search: "",
    linearHiddenTeamIds: loadHiddenLinearTeamIds(),
    jiraHiddenProjectIds: loadHiddenJiraProjectIds(),
  });
}
