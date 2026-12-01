import { isTauri } from "../../platform/tauri/invoke";
import {
  bindHarnessSession,
  isLiveHarness,
  reconcileHarnessSessions,
} from "../../integrations/harness/core/registry";
import {
  markTurnInterrupted,
  stillRunningMessage,
  workspaceFromResumed,
  type ResumedWorkspace,
} from "../../features/sessions/model/inFlight";
import { leafIds } from "../../features/workspace/model/layout";
import {
  sessionWorkCwd,
  type Session,
} from "../../features/sessions/model/session";
import {
  getSession,
  listInFlightSessions,
  listSessionsByProject,
  loadWorkspaceSnapshot,
  shouldPersistSession,
  upsertSession,
  type SessionSummary,
} from "../../features/sessions/data/sessionStore";
import {
  hydrateWorkspaceSnapshot,
  parseWorkspaceSnapshot,
} from "../../features/workspace/model/workspaceSnapshot";
import { loadWindowTransfer } from "../model/windowTransferBootstrap";
import type { WindowTransferPayload } from "../model/windowTransfer";
import {
  lastProjectPath,
  normalizeProjectPath,
  sameProjectPath,
} from "../../features/projects/model/recents";

export type { ResumedWorkspace };

export type BootWorkspace = {
  windowTransfer: WindowTransferPayload | null;
  resumed: ResumedWorkspace | null;
  /** Sidebar rows listed before first paint, so the rail is not empty. */
  history: SessionSummary[];
  historyCwd: string | null;
};

let resumedPromise: Promise<ResumedWorkspace | null> | null = null;
let bootPromise: Promise<BootWorkspace> | null = null;
let bootingResumed: ResumedWorkspace | null = null;

export function loadResumedWorkspace(): Promise<ResumedWorkspace | null> {
  if (!resumedPromise) resumedPromise = loadResumedWorkspaceOnce();
  return resumedPromise;
}

/** Transfer and restore run once; callers share the same promise. */
export function loadBootWorkspace(): Promise<BootWorkspace> {
  if (!bootPromise) {
    bootPromise = (async () => {
      const hintedCwd = lastProjectPath();
      const historyHint = listProjectHistory(hintedCwd);
      const windowTransfer = await loadWindowTransfer();
      if (windowTransfer) {
        const listed = await historyForCwd(
          windowTransfer.projectCwd,
          hintedCwd,
          historyHint,
        );
        return {
          windowTransfer,
          resumed: null,
          history: listed?.rows ?? [],
          historyCwd: listed?.cwd ?? null,
        };
      }
      const [resumed, hinted] = await Promise.all([
        loadResumedWorkspace(),
        historyHint,
      ]);
      const listed = await historyForCwd(
        resumed?.projectCwd ?? hintedCwd,
        hintedCwd,
        Promise.resolve(hinted),
      );
      return {
        windowTransfer: null,
        resumed,
        history: listed?.rows ?? [],
        historyCwd: listed?.cwd ?? null,
      };
    })();
  }
  return bootPromise;
}

async function listProjectHistory(
  cwd: string | null | undefined,
): Promise<{ cwd: string; rows: SessionSummary[] } | null> {
  if (!cwd || cwd === "~") return null;
  try {
    const rows = await listSessionsByProject(cwd);
    return { cwd: normalizeProjectPath(cwd), rows };
  } catch {
    return null;
  }
}

async function historyForCwd(
  cwd: string | null | undefined,
  hintedCwd: string | null | undefined,
  hinted: Promise<{ cwd: string; rows: SessionSummary[] } | null>,
): Promise<{ cwd: string; rows: SessionSummary[] } | null> {
  if (!cwd || cwd === "~") return null;
  if (hintedCwd && sameProjectPath(cwd, hintedCwd)) return hinted;
  return listProjectHistory(cwd);
}

async function loadResumedWorkspaceOnce(): Promise<ResumedWorkspace | null> {
  const [snapshotRaw, refs] = await Promise.all([
    loadWorkspaceSnapshot().catch(() => null),
    listInFlightSessions().catch(() => []),
  ]);
  const interrupted = new Set(refs.map((ref) => ref.sessionId));
  const snapshot = parseWorkspaceSnapshot(snapshotRaw);

  const ids = new Set<string>();
  if (snapshot) {
    for (const stub of snapshot.sessions) ids.add(stub.id);
    for (const tab of snapshot.tabs) {
      for (const id of leafIds(tab.layout)) ids.add(id);
    }
  }
  for (const ref of refs) ids.add(ref.sessionId);

  const loaded = new Map<string, Session>();
  await Promise.all(
    [...ids].map(async (id) => {
      const record = await getSession(id).catch(() => null);
      if (record) loaded.set(id, record);
    }),
  );

  await reconcileRestoredSessions(loaded, refs).catch(() => undefined);

  let workspace = snapshot
    ? hydrateWorkspaceSnapshot(snapshot, loaded, interrupted)
    : null;
  if (!workspace && refs.length > 0) {
    const sessions: Session[] = [];
    for (const ref of refs) {
      const record = loaded.get(ref.sessionId);
      if (!record) continue;
      sessions.push(markTurnInterrupted(record));
    }
    workspace = workspaceFromResumed(sessions);
  }

  bootingResumed = workspace;
  if (workspace) {
    await Promise.all(
      workspace.sessions
        // Idle transcripts already came from disk. Rewriting every open chat
        // here serialized/indexed the entire workspace before first paint.
        .filter(
          (session) =>
            interrupted.has(session.id) && shouldPersistSession(session),
        )
        .map((session) => upsertSession(session).catch(() => null)),
    );
  }
  return workspace;
}

/**
 * Startup reconciliation: compare restored in-flight bindings against the
 * service that is already running, without starting one. A proven miss (404)
 * strips the binding so the next send starts a fresh provider session; a
 * still-running daemon turn gets a visible notice instead of pretending
 * nothing runs. Anything unreachable keeps its binding — a cold service must
 * never look like data loss.
 */
async function reconcileRestoredSessions(
  loaded: Map<string, Session>,
  refs: ReadonlyArray<{ sessionId: string }>,
): Promise<void> {
  if (!isTauri() || refs.length === 0) return;
  const entries = refs.flatMap((ref) => {
    const record = loaded.get(ref.sessionId);
    if (!record?.providerSessionId?.trim()) return [];
    return [
      {
        harness: record.harness,
        sessionId: record.id,
        providerSessionId: record.providerSessionId,
        cwd: sessionWorkCwd(record),
      },
    ];
  });
  if (entries.length === 0) return;
  const results = await reconcileHarnessSessions(entries);
  for (const entry of entries) {
    const record = loaded.get(entry.sessionId);
    if (!record) continue;
    const result = results.get(entry.sessionId);
    if (!result) continue;
    if (result.state === "missing") {
      // The server no longer knows this session; a stale binding would turn
      // the next send into a silent context reset.
      const {
        providerSessionId: _stripped,
        providerAccountId: _cleared,
        ...rest
      } = record;
      loaded.set(entry.sessionId, rest);
    } else if (result.active) {
      loaded.set(entry.sessionId, {
        ...record,
        blocks: [
          ...record.blocks,
          {
            id: crypto.randomUUID(),
            role: "system",
            text: stillRunningMessage(),
          },
        ],
      });
    }
  }
}

export function bindResumedSessions(sessions: Session[]): void {
  for (const session of sessions) {
    if (
      session.worktreeRemoved ||
      !session.providerSessionId ||
      !isLiveHarness(session.harness)
    )
      continue;
    bindHarnessSession(
      session.harness,
      session.id,
      session.providerSessionId,
      sessionWorkCwd(session),
      session.providerAccountId,
      session.blocks,
    );
  }
}

/** Resume restored before App registered live getters; the quit path saves it. */
export function peekBootingResume(): ResumedWorkspace | null {
  return bootingResumed;
}

/** A live workspace supersedes the booting resume, so quit never saves both. */
export function clearBootingResume(): void {
  bootingResumed = null;
}
