import { generatePrContent } from "../../../integrations/harness";
import { recordInboxSelfActivity } from "../../inbox/model/inboxSelfActivity";
import { isRemoteProjectPath } from "../../projects/model/recents";
import type { HarnessId } from "../../sessions/model/session";
import { useLocale } from "../../../shared/lib/locale";
import {
  gitPrCreate,
  gitPush,
  gitSync,
  openUrl,
  type GitDiffIndex,
  type GitPr,
} from "./gitPanelPlatform";
import {
  confirmNative,
  remotePrContent,
  reportGitError,
} from "./gitPanelSupport";

export function useGitSyncActions({
  cwd,
  index,
  pr,
  textHarness,
  setBusy,
  reloadPr,
  onMutated,
}: {
  cwd: string;
  index: GitDiffIndex | null;
  pr: GitPr | null;
  textHarness?: HarnessId;
  setBusy: (value: string | null) => void;
  reloadPr: () => void;
  onMutated: (paths?: string[]) => void;
}) {
  const { t } = useLocale();
  const hasRemote = Boolean(index?.remote);
  const hasOpenPr = pr?.state === "open";
  const diverged = (index?.ahead ?? 0) > 0 && (index?.behind ?? 0) > 0;
  const onDefault =
    !!index?.branch &&
    !!index.defaultBranch &&
    index.branch === index.defaultBranch;
  const canCreatePr =
    hasRemote &&
    !!index?.branch &&
    !!index.defaultBranch &&
    !hasOpenPr &&
    !onDefault &&
    !diverged &&
    index.files.length === 0 &&
    (index?.aheadOfDefault ?? 0) > 0 &&
    (index?.behind ?? 0) === 0;
  const canViewPr = hasOpenPr && !!pr?.url;
  const canPublish = hasRemote && !index?.upstream;
  const canSync =
    hasRemote &&
    Boolean(index?.upstream) &&
    ((index?.ahead ?? 0) > 0 || (index?.behind ?? 0) > 0);

  const recordPrActivity = (number = pr?.number) => {
    if (!number) return;
    recordInboxSelfActivity({
      provider: "github",
      kind: "pr",
      number,
      projectPath: cwd,
    });
  };

  const confirmDefault = async (kind: "push" | "pr") => {
    if (!onDefault || !index?.branch) return true;
    const branch = index.branch;
    return confirmNative(
      t(
        kind === "pr" ? "git.confirm.pr_default" : "git.confirm.push_default",
        { branch },
      ),
    );
  };

  const sync = async () => {
    if (!index || !(canSync || canPublish)) return;
    const pushesCommits = index.ahead > 0;
    setBusy("sync");
    try {
      await gitSync(cwd);
      if (pushesCommits) recordPrActivity();
      onMutated();
      reloadPr();
    } catch (error) {
      reportGitError(error);
      onMutated();
    } finally {
      setBusy(null);
    }
  };

  const openCreatedPr = async () => {
    const content = isRemoteProjectPath(cwd)
      ? await remotePrContent(cwd)
      : await generatePrContent(cwd, textHarness);
    if (!content) throw new Error(t("git.pr.content_error"));
    const url = await gitPrCreate(
      cwd,
      content.title,
      content.body,
      content.base,
      content.head,
    );
    const number = Number(/\/pull\/(\d+)(?:[/?#]|$)/.exec(url)?.[1]);
    if (Number.isInteger(number) && number > 0) recordPrActivity(number);
    await openUrl(url.trim());
  };

  const createPr = async () => {
    if (!canCreatePr) return;
    if (!(await confirmDefault("pr"))) return;
    setBusy("pr");
    try {
      if ((index?.ahead ?? 0) > 0) await gitPush(cwd);
      await openCreatedPr();
      onMutated();
      reloadPr();
    } catch (error) {
      reportGitError(error);
      onMutated();
    } finally {
      setBusy(null);
    }
  };

  return {
    hasRemote,
    hasOpenPr,
    onDefault,
    diverged,
    canCreatePr,
    canViewPr,
    canPublish,
    canSync,
    recordPrActivity,
    confirmDefault,
    sync,
    createPr,
    openCreatedPr,
  };
}
