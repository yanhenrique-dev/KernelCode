import {
  rememberProject,
  type RecentProject,
} from "../../features/projects/model/recents";
import { prepareAttachments } from "../../features/sessions/model/attachments";
import { loadLocale, t as enT, type Translate } from "../../shared/lib/locale";
import {
  mergeModelSettings,
  resolveModel,
} from "../../features/sessions/model/models";
import {
  newSession,
  type Session,
  type Attachment,
} from "../../features/sessions/model/session";
import type { SessionLaunch } from "../../features/sessions/model/sessionLaunch";
import {
  newTab,
  type SplitDir,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import type { SubmissionAcceptance } from "./submissionAcceptance";

/** A launch runs before React mounts it, so the locale resolves here. */
const trNow: Translate = (key, vars) => enT(loadLocale(), key, vars);

/** Complete the workspace handoff before the caller acknowledges the launch. */
export async function acceptSessionLaunch(
  launch: SessionLaunch,
  deliveryId: string,
  workspace: {
    getSessions: () => Session[];
    updateSessions: (update: (sessions: Session[]) => Session[]) => void;
    appendTab: (tab: WorkspaceTab, cwd: string) => void;
    placeSession?: (
      sessionId: string,
      placement: { direction: SplitDir; besideSessionId: string },
      cwd: string,
    ) => string;
    setProjectCwd: (cwd: string) => void;
    setRecents: (recents: RecentProject[]) => void;
    revealTab: (id: string, cwd: string) => void;
    submit: (
      sessionId: string,
      text: string,
      attachments: Attachment[],
      options?: { intent: "plan" | "orchestrate" },
    ) => SubmissionAcceptance;
    saveDraft?: (
      sessionId: string,
      text: string,
      attachments: Attachment[],
      requestId: string,
    ) => SubmissionAcceptance;
  },
  placement?: { direction: SplitDir; besideSessionId: string },
  /** Off for a session followed elsewhere, such as from the Mono that ran it. */
  openTab = true,
): Promise<void> {
  // Rehydrate image previews in this webview; the sender passes paths.
  const attachments = await prepareAttachments(launch.attachments ?? []);
  const existing = workspace
    .getSessions()
    .find((session) => session.id === deliveryId);
  const previous = existing?.blocks.find(
    (block) => block.appRequestId === deliveryId,
  );
  if (previous) {
    if (previous.text !== launch.prompt || (!launch.draft && !!previous.draft))
      throw new Error(trNow("quick_launch.request_reused"));
    return;
  }
  if (
    existing?.quickLaunchAccepted ||
    existing?.blocks.some((block) => block.role === "user" && !block.draft)
  )
    return;
  const created =
    existing ??
    newSession(launch.harness, launch.cwd, launch.model, launch.runtimeMode);
  const session =
    launch.workspaceMode === "worktree"
      ? {
          ...created,
          workspaceMode: "worktree" as const,
          worktreeBase: launch.worktreeBase || "HEAD",
        }
      : launch.worktreeCwd
        ? { ...created, worktreeCwd: launch.worktreeCwd }
        : created;
  session.id = deliveryId;
  if (!existing && launch.sidebarHidden) session.sidebarHidden = true;
  if (launch.modelSettings) {
    session.modelSettings = mergeModelSettings(
      resolveModel(session.harness, session.model),
      launch.modelSettings,
    );
  }
  if (!existing) {
    const tab = newTab(session.id);
    // Resolve the target before adding the session, so a closed pane cannot
    // leave behind an orphaned launch if placement fails.
    const tabId = placement
      ? workspace.placeSession?.(session.id, placement, launch.cwd)
      : tab.id;
    if (!tabId) throw new Error(trNow("quick_launch.pane_missing"));
    workspace.updateSessions((sessions) => [...sessions, session]);
    if (!placement && openTab) workspace.appendTab(tab, launch.cwd);
    if (launch.reveal && (placement || openTab)) {
      // The title bar filters tabs by this project. Select it before the tab.
      workspace.setProjectCwd(launch.cwd);
      workspace.setRecents(rememberProject(launch.cwd));
      workspace.revealTab(tabId, launch.cwd);
    }
  }
  if (launch.draft) {
    if (
      !workspace.saveDraft ||
      !(await workspace.saveDraft(
        session.id,
        launch.prompt,
        attachments,
        deliveryId,
      ))
    ) {
      throw new Error(trNow("quick_launch.draft_failed"));
    }
  } else if (
    !(await workspace.submit(
      session.id,
      launch.prompt,
      attachments,
      ...(launch.intent ? [{ intent: launch.intent }] : []),
    ))
  ) {
    throw new Error(trNow("quick_launch.queue_full"));
  }
  workspace.updateSessions((sessions) =>
    sessions.map((item) =>
      item.id === deliveryId ? { ...item, quickLaunchAccepted: true } : item,
    ),
  );
}
