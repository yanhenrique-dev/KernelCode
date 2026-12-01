import type { InboxAskContext } from "../../inbox/model/inboxAsk";
import {
  HARNESSES,
  newSession,
  normalizeRuntimeMode,
  type HarnessId,
  type RuntimeMode,
  type Session,
} from "../../sessions/model/session";
import type { WorkspaceSessionStub } from "./workspaceSnapshotTypes";

export function sessionStub(session: Session): WorkspaceSessionStub | null {
  if (!session.id) return null;
  return {
    id: session.id,
    cwd: session.cwd || "~",
    harness: session.harness,
    model: session.model,
    modelSettings: { ...session.modelSettings },
    runtimeMode: session.runtimeMode,
    title: session.title,
    ...(session.inboxAsk ? { inboxAsk: session.inboxAsk } : {}),
    ...(session.providerSessionId
      ? { providerSessionId: session.providerSessionId }
      : {}),
    ...(session.branch ? { branch: session.branch } : {}),
    ...(session.worktreeCwd ? { worktreeCwd: session.worktreeCwd } : {}),
    ...(session.worktreeRemoved ? { worktreeRemoved: true } : {}),
  };
}

export function sessionFromStub(stub: WorkspaceSessionStub): Session {
  const session = newSession(
    stub.harness,
    stub.cwd,
    stub.model,
    stub.runtimeMode,
    stub.modelSettings,
  );
  return {
    ...session,
    id: stub.id,
    // A snapshot is a saved choice, not a new conversation. Catalog discovery
    // and the current picker preferences must not replace its model.
    model: stub.model || session.model,
    modelSettings: { ...stub.modelSettings },
    title: stub.title,
    ...(stub.inboxAsk ? { inboxAsk: stub.inboxAsk } : {}),
    ...(stub.providerSessionId
      ? { providerSessionId: stub.providerSessionId }
      : {}),
    ...(stub.providerAccountId
      ? { providerAccountId: stub.providerAccountId }
      : {}),
    ...(stub.branch ? { branch: stub.branch } : {}),
    ...(stub.worktreeCwd ? { worktreeCwd: stub.worktreeCwd } : {}),
    ...(stub.worktreeRemoved ? { worktreeRemoved: true } : {}),
  };
}

export function sanitizeStub(raw: unknown): WorkspaceSessionStub | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== "string" || !value.id) return null;
  const harness = asHarness(value.harness);
  const runtimeMode = asRuntimeMode(value.runtimeMode);
  if (!harness || !runtimeMode) return null;
  const modelSettings =
    value.modelSettings &&
    typeof value.modelSettings === "object" &&
    !Array.isArray(value.modelSettings)
      ? Object.fromEntries(
          Object.entries(value.modelSettings as Record<string, unknown>).filter(
            (entry): entry is [string, string] => typeof entry[1] === "string",
          ),
        )
      : {};
  return {
    id: value.id,
    cwd:
      typeof value.cwd === "string" && value.cwd.trim()
        ? value.cwd.trim()
        : "~",
    harness,
    model: typeof value.model === "string" ? value.model : "",
    modelSettings,
    runtimeMode,
    title: typeof value.title === "string" ? value.title : "",
    ...(value.inboxAsk && typeof value.inboxAsk === "object"
      ? { inboxAsk: value.inboxAsk as InboxAskContext }
      : {}),
    ...(typeof value.providerSessionId === "string" && value.providerSessionId
      ? { providerSessionId: value.providerSessionId }
      : {}),
    ...(typeof value.providerAccountId === "string" &&
    /^[A-Za-z0-9_-]+$/.test(value.providerAccountId)
      ? { providerAccountId: value.providerAccountId }
      : {}),
    ...(typeof value.branch === "string" && value.branch.trim()
      ? { branch: value.branch.trim() }
      : {}),
    ...(typeof value.worktreeCwd === "string" && value.worktreeCwd.trim()
      ? { worktreeCwd: value.worktreeCwd.trim() }
      : {}),
    ...(value.worktreeRemoved === true ? { worktreeRemoved: true } : {}),
  };
}

function asHarness(value: unknown): HarnessId | null {
  return typeof value === "string" && (HARNESSES as string[]).includes(value)
    ? (value as HarnessId)
    : null;
}

function asRuntimeMode(value: unknown): RuntimeMode | null {
  return typeof value === "string" ? normalizeRuntimeMode(value) : null;
}
