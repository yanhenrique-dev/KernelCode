import { useEffect, useRef, useState } from "react";
import { confirmAction, showError } from "../../../shared/lib/dialogs";
import {
  generateCommitMessage,
  generatePrContent,
} from "../../../integrations/harness";
import { useLocale } from "../../../shared/lib/locale";
import {
  gitCommit,
  gitPrCreate,
  gitPush,
  gitSync,
  notifyGitChanged,
  openUrl,
  type GitDiffIndex,
} from "../../source-control/ui/gitPanelPlatform";
import { usePrStatus } from "../../source-control/ui/GitChangesPanel";
import { invalidateWatchedFiles } from "../../files/model/fileWatch";
import { recordInboxSelfActivity } from "../../inbox/model/inboxSelfActivity";
import {
  keepSessionChanges,
  notifyReviewChanged,
} from "../../sessions/model/checkpoint";
import type { HarnessId } from "../../sessions/model/session";
import type { MonoProjectFile } from "./monoProjectCommitTypes";
import { useMonoProjectStaging } from "./useMonoProjectStaging";

function fail(error: unknown) {
  void showError(error);
}

/**
 * State and Git actions behind one Mono project's commit panel. The status,
 * staging, commit, push and pull-request paths stay together so the component
 * can render them without owning their concurrency.
 */
export function useMonoProjectCommit({
  sessionId,
  cwd,
  root,
  files,
  index,
  reloadIndex,
  textHarness,
}: {
  sessionId: string;
  cwd: string;
  root: string;
  files: MonoProjectFile[];
  index: GitDiffIndex | null;
  reloadIndex: () => void;
  textHarness?: HarnessId;
}) {
  const { t } = useLocale();
  const { pr, reload: reloadPr } = usePrStatus(root, index?.branch);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const generateAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => () => generateAbortRef.current?.abort(), []);

  const changed = index?.files ?? [];
  // The Git index itself, as in the project's Changes panel.
  const staged = changed.filter((file) => file.staged);
  const unstaged = changed.filter((file) => file.unstaged);
  const hasRemote = Boolean(index?.remote);
  const hasOpenPr = pr?.state === "open";
  const diverged = (index?.ahead ?? 0) > 0 && (index?.behind ?? 0) > 0;
  const onDefault =
    !!index?.branch &&
    !!index.defaultBranch &&
    index.branch === index.defaultBranch;
  const canCommit = staged.length > 0 && message.trim().length > 0 && !busy;
  const canCommitPush = canCommit && hasRemote && !diverged;
  const canCommitPushPr = canCommitPush && !hasOpenPr && !onDefault;
  const canPublish = hasRemote && !!index && !index.upstream;
  const canSync =
    hasRemote &&
    Boolean(index?.upstream) &&
    ((index?.ahead ?? 0) > 0 || (index?.behind ?? 0) > 0);
  const canCreatePr =
    hasRemote &&
    !!index?.branch &&
    !!index.defaultBranch &&
    !hasOpenPr &&
    !onDefault &&
    !diverged &&
    (index?.aheadOfDefault ?? 0) > 0 &&
    (index?.behind ?? 0) === 0;

  const settle = () => {
    reloadIndex();
    reloadPr();
    notifyGitChanged();
  };

  const { onAction, onFolderAction, stageAll, unstageAll } =
    useMonoProjectStaging({
      sessionId,
      root,
      busy,
      setBusy,
      settle,
    });

  const recordPrActivity = (number = pr?.number) => {
    if (!number) return;
    recordInboxSelfActivity({
      provider: "github",
      kind: "pr",
      number,
      projectPath: root,
    });
  };

  const confirmDefault = (kind: "push" | "pr") =>
    !onDefault || !index?.branch
      ? Promise.resolve(true)
      : confirmAction(
          t(
            kind === "pr"
              ? "git.confirm.pr_default"
              : "git.confirm.push_default",
            { branch: index.branch },
          ),
        );

  const openCreatedPr = async () => {
    const content = await generatePrContent(root, textHarness);
    if (!content) throw new Error(t("git.pr.content_error"));
    const url = await gitPrCreate(
      root,
      content.title,
      content.body,
      content.base,
      content.head,
    );
    const number = Number(/\/pull\/(\d+)(?:[/?#]|$)/.exec(url)?.[1]);
    if (Number.isInteger(number) && number > 0) recordPrActivity(number);
    await openUrl(url.trim());
  };

  const generate = async () => {
    if (busy || staged.length === 0 || generateAbortRef.current) return;
    const controller = new AbortController();
    generateAbortRef.current = controller;
    setBusy("generate");
    try {
      const generated = await generateCommitMessage(
        root,
        textHarness,
        controller.signal,
      );
      if (!controller.signal.aborted) setMessage(generated);
    } catch (error) {
      if (!controller.signal.aborted) fail(error);
    } finally {
      if (generateAbortRef.current === controller) {
        generateAbortRef.current = null;
        setBusy(null);
      }
    }
  };

  const cancelGenerate = () => {
    generateAbortRef.current?.abort();
    generateAbortRef.current = null;
    setBusy(null);
  };

  const commit = async (push: boolean, createPr = false) => {
    if (!canCommit) return;
    if (
      (push || createPr) &&
      !(await confirmDefault(createPr ? "pr" : "push"))
    ) {
      return;
    }
    setBusy(createPr ? "pr" : "commit");
    // Only files committed whole leave the session's review. Index the fully
    // staged paths first so a large change list stays linear, not quadratic.
    const fullyStaged = new Set(
      staged.filter((file) => !file.unstaged).map((file) => file.relative),
    );
    const committed = files.filter((entry) => fullyStaged.has(entry.relative));
    try {
      await gitCommit(root, message, false);
      // Committed work is accepted work: clear it from the session's review.
      for (const entry of committed) {
        await keepSessionChanges(sessionId, cwd, entry.file.relative);
      }
      notifyReviewChanged(sessionId);
      invalidateWatchedFiles(committed.map((entry) => entry.file.path));
      setMessage("");
      if (push || createPr) {
        await gitPush(root);
        recordPrActivity();
      }
      if (createPr) await openCreatedPr();
      setStatus(
        t(
          createPr
            ? "mono.commit.status.pr_created"
            : push
              ? "mono.commit.status.pushed"
              : "mono.commit.status.committed",
        ),
      );
    } catch (error) {
      fail(error);
    } finally {
      settle();
      setBusy(null);
    }
  };

  const sync = async () => {
    if (!index || !(canSync || canPublish)) return;
    const pushesCommits = index.ahead > 0;
    setBusy("sync");
    try {
      await gitSync(root);
      if (pushesCommits) recordPrActivity();
    } catch (error) {
      fail(error);
    } finally {
      settle();
      setBusy(null);
    }
  };

  const createPr = async () => {
    if (!canCreatePr || !(await confirmDefault("pr"))) return;
    setBusy("pr");
    try {
      if ((index?.ahead ?? 0) > 0) await gitPush(root);
      await openCreatedPr();
    } catch (error) {
      fail(error);
    } finally {
      settle();
      setBusy(null);
    }
  };

  return {
    pr,
    message,
    setMessage,
    busy,
    status,
    staged,
    unstaged,
    hasRemote,
    hasOpenPr,
    onDefault,
    canCommit,
    canCommitPush,
    canCommitPushPr,
    canPublish,
    canSync,
    canCreatePr,
    generate,
    cancelGenerate,
    commit,
    sync,
    createPr,
    onAction,
    onFolderAction,
    stageAll,
    unstageAll,
  };
}
