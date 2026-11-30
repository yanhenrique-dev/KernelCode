import { describe, expect, it } from "vitest";
import type { Translate } from "../../../shared/lib/locale";
import { inboxEmptyMessage } from "./inboxEmptyMessage";

const t = ((key: string) => key) as Translate;

const base = {
  source: "github" as const,
  narrowedByUser: false,
  searchNarrowed: false,
  assignedToMe: false,
  projectCount: 2,
};

describe("inboxEmptyMessage", () => {
  it("uses the source label in tracker messages", () => {
    expect(
      inboxEmptyMessage(
        { ...base, source: "linear", narrowedByUser: true, searchNarrowed: true },
        t,
        "Linear",
      ),
    ).toBe("inbox.list.empty_search_tracker");
    expect(
      inboxEmptyMessage(
        { ...base, source: "jira", narrowedByUser: true },
        t,
        "Jira",
      ),
    ).toBe("inbox.list.empty_filter_tracker");
    expect(inboxEmptyMessage({ ...base, source: "linear" }, t, "Linear")).toBe(
      "inbox.list.empty_tracker",
    );
  });

  it("distinguishes merge requests from pull requests", () => {
    expect(
      inboxEmptyMessage(
        { ...base, source: "gitlab", narrowedByUser: true, searchNarrowed: true },
        t,
        "GitLab",
      ),
    ).toBe("inbox.list.empty_search_mr");
    expect(
      inboxEmptyMessage(
        { ...base, source: "github", narrowedByUser: true, searchNarrowed: true },
        t,
        "GitHub",
      ),
    ).toBe("inbox.list.empty_search_pr");
  });

  it("keeps the attention/empty-source branch for GitLab and Azure DevOps", () => {
    expect(
      inboxEmptyMessage(
        {
          ...base,
          source: "gitlab",
          narrowedByUser: true,
          assignedToMe: true,
        },
        t,
        "GitLab",
      ),
    ).toBe("inbox.list.empty_attention");
    expect(
      inboxEmptyMessage(
        { ...base, source: "azuredevops", narrowedByUser: true },
        t,
        "Azure DevOps",
      ),
    ).toBe("inbox.list.empty_ado");
  });

  it("falls back to the project hint when no project is selected", () => {
    expect(
      inboxEmptyMessage({ ...base, source: "github", projectCount: 0 }, t, "GitHub"),
    ).toBe("inbox.list.empty_project");
    expect(
      inboxEmptyMessage({ ...base, source: "gitlab", projectCount: 0 }, t, "GitLab"),
    ).toBe("inbox.list.empty_project");
  });

  it("uses the search hint when projects exist but the source has no items", () => {
    expect(inboxEmptyMessage(base, t, "GitHub")).toBe(
      "inbox.list.empty_search_pr",
    );
    expect(inboxEmptyMessage({ ...base, source: "gitlab" }, t, "GitLab")).toBe(
      "inbox.list.empty_search_mr",
    );
  });
});
