import type { InboxItem } from "./githubTasks";
import { jiraIssueDetails, peekJiraIssueDetails } from "./jira";
import { linearIssueDetails, peekLinearIssueDetails } from "./linear";
import { loadLocale, t as translate } from "../../../shared/lib/locale";

const tr = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) =>
  translate(loadLocale(), key, vars);

/** Load tracker context before opening a session, including from list actions. */
export async function inboxTrackerDescription(
  item: InboxItem,
  body?: string,
): Promise<string | undefined> {
  if (item.provider !== "linear" && item.provider !== "jira") return body;
  if (body !== undefined) return body;
  if (item.provider === "jira") {
    const key = item.identifier?.trim();
    if (!key) throw new Error(tr("inbox.detail.missing_jira"));
    return (peekJiraIssueDetails(key) ?? (await jiraIssueDetails(key))).body;
  }
  if (!item.id) throw new Error(tr("inbox.detail.missing_linear"));
  return (
    peekLinearIssueDetails(item.id) ?? (await linearIssueDetails(item.id))
  ).body;
}
