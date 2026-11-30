import { loadLocale, t as translate } from "../../../shared/lib/locale";
import { leafIds, type WorkspaceTab } from "../../workspace/model/layout";
import type { Block, Session } from "../../sessions/model/session";
import { toolCallLabel } from "../../sessions/model/transcriptActivity";

const tr = (key: Parameters<typeof translate>[1]) =>
  translate(loadLocale(), key);

export type PendingApprovalNotice = {
  sessionId: string;
  requestId: number;
  label: string;
  kind: "approval" | "question";
  block?: Block;
};

/** Latest undecided approval or clarifying question in a session, if any. */
export function pendingApprovalForSession(
  session: Session,
): PendingApprovalNotice | null {
  if (session.pendingQuestion) {
    return {
      sessionId: session.id,
      requestId: session.pendingQuestion.requestId,
      label:
        session.pendingQuestion.title ||
        session.pendingQuestion.questions[0]?.prompt ||
        tr("approval.kind.question"),
      kind: "question",
    };
  }
  for (let i = session.blocks.length - 1; i >= 0; i--) {
    const block = session.blocks[i];
    if (!block.approval || block.approval.decided) continue;
    return {
      sessionId: session.id,
      requestId: block.approval.requestId,
      label: toolCallLabel(block, session.cwd, tr),
      kind: "approval",
      block,
    };
  }
  return null;
}

/** True when the conversation pane for this session is focused and active. */
export function isSessionConversationFocused(
  sessionId: string,
  activeTabId: string,
  tabs: readonly WorkspaceTab[],
  composerFocused: boolean,
): boolean {
  if (!composerFocused) return false;
  const tab = tabs.find((entry) => entry.id === activeTabId);
  if (!tab || tab.focusedId !== sessionId) return false;
  return leafIds(tab.layout).includes(sessionId);
}

export function hiddenApprovalNotices(
  sessions: readonly Session[],
  activeTabId: string,
  tabs: readonly WorkspaceTab[],
  composerFocused: boolean,
): Array<PendingApprovalNotice & { session: Session }> {
  const notices: Array<PendingApprovalNotice & { session: Session }> = [];
  for (const session of sessions) {
    if (session.inboxAsk) continue;
    // An orchestrated worker answers to its lead, never to the user directly.
    if (session.orchestrationLeadId) continue;
    const pending = pendingApprovalForSession(session);
    if (!pending) continue;
    if (
      isSessionConversationFocused(
        session.id,
        activeTabId,
        tabs,
        composerFocused,
      )
    ) {
      continue;
    }
    notices.push({ ...pending, session });
  }
  return notices;
}
