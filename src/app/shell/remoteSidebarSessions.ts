import type { HostSessionSummary } from "../../features/connections/model/protocol";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import { normalizeRuntimeMode } from "../../features/sessions/model/session";

/** The sidebar row for a session listed by a connected host. */
export function remoteSessionSummary(
  session: HostSessionSummary,
  cwd: string,
): SessionSummary {
  return {
    id: session.id,
    cwd,
    harness: session.harness,
    model: session.model ?? "",
    runtimeMode: normalizeRuntimeMode(session.runtimeMode),
    providerSessionId: session.providerSessionId ?? undefined,
    title: session.title,
    createdAt: session.createdAt ?? session.updatedAt,
    updatedAt: session.updatedAt,
    archived: session.archived,
    pinned: session.pinned,
    linkedWorkItem: session.linkedWorkItem,
    draft: session.draft,
    repo: session.repo,
    branch: session.branch,
    worktreeCwd: session.worktreeCwd,
  };
}

/** Busy and approval markers for a remote project's rows. */
export function remoteSessionSignals(
  sessions: readonly HostSessionSummary[],
): { busySessionIds: Set<string>; approvalSessionIds: Set<string> } {
  const busySessionIds = new Set<string>();
  const approvalSessionIds = new Set<string>();
  for (const session of sessions) {
    if (session.needsInput) approvalSessionIds.add(session.id);
    else if (session.status === "running") busySessionIds.add(session.id);
  }
  return { busySessionIds, approvalSessionIds };
}
