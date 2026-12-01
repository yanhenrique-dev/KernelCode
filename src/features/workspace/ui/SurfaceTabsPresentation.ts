import { t, type Translate } from "../../../shared/lib/locale";
import { basename } from "../../../shared/lib/paths";
import {
  isAgentTab,
  isChangesTab,
  isCommitTab,
  isPlanTab,
  isReleaseNotesTab,
  isReviewTab,
  isSessionChangesTab,
  isTerminalTab,
  type FilePaneTab,
} from "../model/layout";
import { releaseNotesTitle } from "../model/releaseNotes";
import { terminalTabLabel } from "../../terminal/model/terminalTab";
import type { SurfaceTabPresentation } from "./SurfaceTabsTypes";

const enTranslate: Translate = (key, vars) => t("en", key, vars);

export function surfaceTabPresentation(
  file: FilePaneTab,
  tr: Translate = enTranslate,
): SurfaceTabPresentation {
  if (isReleaseNotesTab(file)) {
    const title = releaseNotesTitle(file.releaseNotes.version);
    return {
      name: title,
      label: title,
      iconName: "CHANGELOG.md",
      tooltip: title,
    };
  }

  if (isChangesTab(file)) {
    const staged = file.changeKind === "staged";
    return {
      name: staged ? tr("git.section.staged") : tr("git.section.unstaged"),
      label: staged ? tr("git.section.staged") : tr("git.section.unstaged"),
      iconName: "CHANGES",
      tooltip: staged ? tr("surface.tabs.staged_hint") : tr("surface.tabs.unstaged_hint"),
    };
  }

  if (isSessionChangesTab(file)) {
    return {
      name: tr("surface.tabs.session_changes"),
      label: tr("surface.tabs.session_changes"),
      iconName: "CHANGES",
      tooltip: tr("surface.tabs.session_changes_hint"),
    };
  }

  if (isAgentTab(file)) {
    const name = file.path.trim() || tr("surface.tabs.agent");
    return {
      name,
      label: name,
      iconName: "AGENT",
      tooltip: `${name} — ${tr("surface.tabs.orchestration_agent")}`,
    };
  }

  if (isCommitTab(file)) {
    const name = file.commit.subject.trim() || file.commit.shortSha;
    return {
      name,
      label: name,
      iconName: "CHANGES",
      tooltip: `${file.commit.shortSha} — ${file.commit.subject}`,
    };
  }

  const review = isReviewTab(file);
  const terminal = isTerminalTab(file);
  const name = isPlanTab(file)
    ? file.plan.title.trim() || tr("surface.tabs.plan")
    : terminal
      ? terminalTabLabel(file)
      : basename(file.path);
  return {
    name,
    label: review ? `${name} ${tr("surface.tabs.working_tree")}` : name,
    iconName: isPlanTab(file) ? "plan.md" : name,
    tooltip: isPlanTab(file)
      ? name
      : terminal
        ? `${name} — ${file.cwd}`
        : review
          ? `${file.path} ${tr("surface.tabs.working_tree")}`
          : file.path,
  };
}

/** Tab tooltip: the path, then what is wrong with it. */
export function appendProblems(
  title: string,
  errors: number,
  tr: Translate = enTranslate,
): string {
  if (!errors) return title;
  return errors === 1
    ? `${title} — ${tr("surface.tabs.problems_one", { count: errors })}`
    : `${title} — ${tr("surface.tabs.problems_other", { count: errors })}`;
}
