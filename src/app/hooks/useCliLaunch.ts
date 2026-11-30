import {
  useEffect,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { flushSync } from "react-dom";
import {
  canAccessAgentAppProject,
  handleAgentApp,
  type AgentAppHost,
  type AppSessionListing,
  type AppSessionPlacement,
} from "../../features/agent-app/model/agentApp";
import {
  getArtifact,
  recordArtifactCard,
  saveArtifact,
} from "../../features/artifacts/data/artifacts";
import {
  dismissQueuedMonoSessionCompletion,
  monoSessionCompletionResult,
  type MonoSessionCompletionBatches,
} from "../../features/monos/model/monoSessionCompletion";
import {
  findMono,
  isMonoSession,
  monoForSession,
  monoLook,
} from "../../features/monos/model/mono";
import { readMonoConversation } from "../../features/monos/model/monoConversation";
import {
  loadMonoFiles,
  readAgentFile,
  writeAgentFile,
} from "../../features/monos/model/monoFiles";
import {
  habitRunMono,
  isHabitRun,
  loadHabits,
  noteHabitRunLaunch,
  updateHabits,
} from "../../features/monos/model/monoHabits";
import { recordMonoSpawnedSession } from "../../features/monos/model/monoSpawnedSessions";
import {
  orchestrator,
  type ControlOutcome,
} from "../../features/orchestration/model/orchestration";
import { resolveModel } from "../../features/sessions/model/models";
import { sameProjectPath } from "../../features/projects/model/recents";
import { sessionConversationPage } from "../../features/agent-app/model/sessionConversation";
import {
  sessionDraftBlock,
  type Attachment,
  type MonoSpawnedSession,
  type Session,
} from "../../features/sessions/model/session";
import type { SessionLaunch } from "../../features/sessions/model/sessionLaunch";
import {
  getSession,
  listSessionsByProject,
  upsertSession,
} from "../../features/sessions/data/sessionStore";
import { groupMonoTurns } from "../../features/sessions/model/transcriptActivity";
import {
  NOTES_CHANGED_EVENT,
  upsertNote,
} from "../../features/notes";
import { listen } from "../../platform/tauri/events";
import { invoke } from "../../platform/tauri/invoke";
import { TAURI_EVENTS } from "../../shared/lib/tauriEvents";
import { submitWithSettlement } from "../model/managedSubmission";
import type { SubmissionAcceptance } from "../model/submissionAcceptance";
import type { Submit } from "../model/submission";
import { CliReceipts, receiptKey } from "../../features/agent-app/model/cliReceipts";
import {
  CLI_ERRORS,
  cliNamespace,
  signatureOf,
  type CliRequest,
} from "../../features/agent-app/model/cliProtocol";

export type CliLaunchPorts = {
  sessions: {
    ref: RefObject<Session[]>;
    set: Dispatch<SetStateAction<Session[]>>;
    ensureOpen: (sessionId: string) => Promise<Session | null>;
    submit: Submit;
    saveDraft: (
      sessionId: string,
      text: string,
      attachments?: Attachment[],
      appRequestId?: string,
    ) => SubmissionAcceptance;
    turnGen: RefObject<Map<string, number>>;
  };
  launch: {
    start: (
      launch: SessionLaunch,
      id: string,
      placement?: AppSessionPlacement,
      onSettled?: (outcome: ControlOutcome) => void,
      openTab?: boolean,
    ) => Promise<void>;
  };
  lifecycle: {
    stop: (sessionId: string) => Promise<unknown> | void;
    remove: (
      sessionId: string,
      mode: "archive" | "delete",
      skipDeleteConfirm?: boolean,
      origin?: "ui" | "cli",
    ) => Promise<boolean>;
    removing: RefObject<Set<string>>;
    switchingWorktrees: RefObject<Map<string, string>>;
    flushEvents: () => void;
  };
  mono: {
    completionBatches: RefObject<MonoSessionCompletionBatches | null>;
  };
  worktrees: {
    list: AgentAppHost["worktrees"];
    create: AgentAppHost["createWorktree"];
  };
  reply: {
    respond: (
      id: string,
      response: { ok: true; result: unknown } | { ok: false; error: string },
    ) => Promise<unknown>;
    onError: (error: unknown) => void;
  };
};

/**
 * Answers CLI requests for the app namespace: sessions, drafts, notes,
 * artifacts, worktrees, Mono habits and agent files. The listener is mounted
 * once and reads the newest ports through a ref, so `App` can rebuild them on
 * every render without resubscribing.
 */
export function useCliLaunch(ports: CliLaunchPorts) {
  const current = useRef(ports);
  current.current = ports;
  const receipts = useRef(new CliReceipts());

  useEffect(() => {
    const listening = listen<CliRequest>(
      TAURI_EVENTS.CONTROL_REQUEST,
      ({ payload }) => {
        const respond = current.current.reply;
        const handle = async () => {
          const {
            sessions: sessionPort,
            launch: launcher,
            lifecycle,
            mono,
          } = current.current;
          if (cliNamespace(payload.namespace) === "control") {
            return orchestrator.handle(
              payload.sessionId,
              payload.requestId,
              payload.action,
              payload.input,
            );
          }
          const source = sessionPort.ref.current.find(
            (session) => session.id === payload.sessionId,
          );
          if (
            !source ||
            source.inboxAsk ||
            source.orchestrationLeadId ||
            orchestrator.run(source.id)
          )
            throw new Error(CLI_ERRORS.unavailableSession);
          const key = receiptKey(source.id, payload.requestId);
          const signature = signatureOf(payload.action, payload.input);
          const previous = receipts.current.get(key);
          if (previous) {
            if (previous.signature !== signature)
              throw new Error(CLI_ERRORS.receiptConflict);
            return previous.promise;
          }
          const sourceMono =
            monoForSession(source.id) ?? findMono(habitRunMono(source.id) ?? "");
          const canAccessProject = (cwd: string) =>
            canAccessAgentAppProject(source, cwd, sourceMono?.projects);
          const sourceTurn = sessionPort.turnGen.current.get(source.id) ?? 0;
          const sourceTurns = isMonoSession(source.id)
            ? groupMonoTurns(source.blocks)
            : [];
          const sourceTurnId = sourceTurns[sourceTurns.length - 1]?.[0]?.id;
          const rememberSession = (entry: MonoSpawnedSession) => {
            // A habit run is thrown away when it ends; its launches go on the
            // report it posts to the Mono's chat instead.
            if (isHabitRun(source.id)) {
              noteHabitRunLaunch(source.id, entry);
              return;
            }
            if (!sourceTurnId) return;
            const next = sessionPort.ref.current.map((session) =>
              session.id === source.id
                ? recordMonoSpawnedSession(session, sourceTurnId, entry)
                : session,
            );
            if (
              next.every(
                (session, index) =>
                  session === sessionPort.ref.current[index],
              )
            )
              return;
            sessionPort.ref.current = next;
            sessionPort.set(next);
          };
          const monitorCompletion = (
            monoId: string,
            sessionId: string,
            requestId: string,
            project: string,
            prompt: string,
          ) => {
            const settle = mono.completionBatches.current!.watch(
              { monoId, turn: sourceTurn },
              requestId,
              sessionId,
              { awaitAcceptance: true },
            );
            return Object.assign(
              (outcome: ControlOutcome) =>
                settle(
                  monoSessionCompletionResult({
                    requestId,
                    sessionId,
                    project,
                    prompt,
                    outcome,
                    session: sessionPort.ref.current.find(
                      (session) => session.id === sessionId,
                    ),
                  }),
                ),
              { accept: settle.accept, discard: settle.discard },
            );
          };
          const dismissCompletion = (sessionId: string) => {
            if (!isMonoSession(source.id)) return;
            mono.completionBatches.current!.dismissSession(
              source.id,
              sessionId,
            );
            flushSync(() =>
              sessionPort.set((previous) =>
                previous.map((session) =>
                  session.id === source.id
                    ? dismissQueuedMonoSessionCompletion(session, sessionId)
                    : session,
                ),
              ),
            );
          };
          const promise = handleAgentApp(
            source,
            payload.requestId,
            payload.action,
            payload.input,
            {
              start: async (launch, id, placement, notifyMonoId) => {
                const rememberLaunch = () => {
                  const created =
                    sessionPort.ref.current.find(
                      (session) => session.id === id,
                    ) ?? existing;
                  rememberSession({
                    sessionId: id,
                    cwd: created?.cwd ?? launch.cwd,
                    title:
                      created?.title ?? launch.prompt.trim().slice(0, 300),
                    harness: created?.harness ?? launch.harness,
                    model:
                      created?.model ??
                      resolveModel(launch.harness, launch.model).id,
                  });
                };
                const open = sessionPort.ref.current.find(
                  (session) => session.id === id,
                );
                const stored = open ? null : await getSession(id);
                const existing = open ?? stored;
                const previous = existing?.blocks.find(
                  (block) => block.appRequestId === id,
                );
                if (previous) {
                  if (
                    previous.text !== launch.prompt ||
                    (!launch.draft && !!previous.draft)
                  )
                    throw new Error(
                      "Request ID was already used for another session launch",
                    );
                  rememberLaunch();
                  return;
                }
                if (
                  existing?.blocks.some(
                    (block) => block.role === "user" && !block.draft,
                  )
                ) {
                  rememberLaunch();
                  return;
                }
                if (existing && sessionDraftBlock(existing))
                  throw new Error("Session ID already has a different draft");
                const onSettled = notifyMonoId
                  ? monitorCompletion(
                      notifyMonoId,
                      id,
                      id,
                      launch.cwd,
                      launch.prompt,
                    )
                  : undefined;
                try {
                  // Started sessions wait in the sidebar, under the session
                  // that started them, until the user opens one. Only an
                  // explicit split, or a reveal from a regular session, puts
                  // one in the workspace.
                  await launcher.start(
                    launch,
                    id,
                    placement,
                    onSettled,
                    !!placement ||
                      (!isMonoSession(source.id) && launch.reveal),
                  );
                  rememberLaunch();
                  onSettled?.accept();
                } catch (error) {
                  onSettled?.discard();
                  throw error;
                }
              },
              sessions: async (cwd): Promise<AppSessionListing[]> => {
                const stored = await listSessionsByProject(cwd);
                const byId = new Map<string, AppSessionListing>();
                for (const session of stored) {
                  if (session.orchestrationLeadId) continue;
                  byId.set(session.id, {
                    id: session.id,
                    title: session.title,
                    harness: session.harness,
                    model: session.model,
                    busy: false,
                    hasDraft: !!session.draft,
                    archived: !!session.archived,
                  });
                }
                for (const session of sessionPort.ref.current) {
                  if (
                    session.orchestrationLeadId ||
                    isHabitRun(session.id) ||
                    !sameProjectPath(session.cwd, cwd)
                  )
                    continue;
                  byId.set(session.id, {
                    id: session.id,
                    title: session.title,
                    harness: session.harness,
                    model: session.model,
                    busy: !!session.busy,
                    hasDraft: !!sessionDraftBlock(session),
                    archived: byId.get(session.id)?.archived ?? false,
                  });
                }
                return [...byId.values()];
              },
              session: async (id) => {
                const target =
                  sessionPort.ref.current.find(
                    (session) => session.id === id,
                  ) ?? (await getSession(id));
                return target &&
                  !target.orchestrationLeadId &&
                  canAccessProject(target.cwd)
                  ? target
                  : null;
              },
              readConversation: async (target, options) =>
                isMonoSession(target.id)
                  ? readMonoConversation(target, options)
                  : sessionConversationPage(target, options),
              send: async (id, prompt, requestId, notifyMonoId) => {
                const target = await sessionPort.ensureOpen(id);
                if (
                  !target ||
                  target.orchestrationLeadId ||
                  !canAccessProject(target.cwd) ||
                  orchestrator.run(id)
                )
                  throw new Error("Session is unavailable in this project");
                const rememberFollowUp = () => {
                  const current =
                    sessionPort.ref.current.find(
                      (session) => session.id === id,
                    ) ?? target;
                  rememberSession({
                    sessionId: id,
                    cwd: current.cwd,
                    title: current.title,
                    harness: current.harness,
                    model: current.model,
                  });
                };
                const previous = target.blocks.find(
                  (block) => block.appRequestId === requestId,
                );
                if (previous) {
                  if (previous.text !== prompt)
                    throw new Error(
                      "Request ID was already used with another prompt",
                    );
                  if (previous.draft)
                    throw new Error("Request ID belongs to an unsent draft");
                  rememberFollowUp();
                  return { alreadySubmitted: true };
                }
                if (target.busy)
                  throw new Error(
                    "Session is busy; try again when it finishes",
                  );
                if (sessionDraftBlock(target))
                  throw new Error(
                    "Session already has a draft; send or remove it first",
                  );
                const onSettled = notifyMonoId
                  ? monitorCompletion(
                      notifyMonoId,
                      id,
                      requestId,
                      target.cwd,
                      prompt,
                    )
                  : undefined;
                const accepted = onSettled
                  ? await submitWithSettlement({
                      submit: (onSettled) =>
                        sessionPort.submit(id, prompt, [], {
                          appRequestId: requestId,
                          onSettled,
                        }),
                      onSettled,
                      rejectionMessage:
                        "The monitored follow-up could not start.",
                    })
                  : await sessionPort.submit(id, prompt, [], {
                      appRequestId: requestId,
                    });
                if (!accepted) {
                  onSettled?.discard();
                  throw new Error("Session could not accept the follow-up");
                }
                rememberFollowUp();
                onSettled?.accept();
                return { alreadySubmitted: false };
              },
              draft: async (id, prompt, requestId) => {
                const target = await sessionPort.ensureOpen(id);
                if (
                  !target ||
                  target.orchestrationLeadId ||
                  !canAccessProject(target.cwd) ||
                  orchestrator.run(id)
                )
                  throw new Error("Session is unavailable in this project");
                const previous = target.blocks.find(
                  (block) => block.appRequestId === requestId,
                );
                if (previous) {
                  if (previous.text !== prompt)
                    throw new Error(
                      "Request ID was already used with another prompt",
                    );
                  return { alreadySaved: true, draft: !!previous.draft };
                }
                if (target.busy)
                  throw new Error(
                    "Session is busy; try again when it finishes",
                  );
                if (sessionDraftBlock(target))
                  throw new Error(
                    "Session already has a draft; send or remove it first",
                  );
                const saved = flushSync(() =>
                  sessionPort.saveDraft(id, prompt, [], requestId),
                );
                if (!saved)
                  throw new Error("Session could not accept a draft");
                return { alreadySaved: false, draft: true };
              },
              stop: async (id) => {
                if (
                  lifecycle.removing.current.has(id) ||
                  lifecycle.switchingWorktrees.current.has(id)
                )
                  throw new Error(
                    "Session is being removed or changing worktrees",
                  );
                const target = sessionPort.ref.current.find(
                  (session) => session.id === id,
                );
                if (!target) {
                  dismissCompletion(id);
                  return;
                }
                if (
                  target.orchestrationLeadId ||
                  !canAccessProject(target.cwd) ||
                  isMonoSession(id) ||
                  isHabitRun(id)
                )
                  throw new Error("Session is unavailable in this project");
                await flushSync(() => lifecycle.stop(id));
                lifecycle.flushEvents();
                dismissCompletion(id);
              },
              remove: async (id, mode) => {
                const target = await sessionPort.ensureOpen(id);
                if (
                  !target ||
                  target.orchestrationLeadId ||
                  !canAccessProject(target.cwd) ||
                  isMonoSession(id) ||
                  isHabitRun(id)
                )
                  throw new Error("Session is unavailable in this project");
                const removed = await lifecycle.remove(id, mode, true, "cli");
                if (!removed)
                  throw new Error(
                    `Session could not be ${mode === "archive" ? "archived" : "deleted"}; another session operation is in progress`,
                  );
                dismissCompletion(id);
              },
              worktrees: (cwd) => ports.worktrees.list(cwd),
              createWorktree: (cwd, branch, base, existing) =>
                ports.worktrees.create(cwd, branch, base, existing),
              notes: () => invoke("notes_list"),
              note: (id) => invoke("notes_get", { id }),
              saveNote: async (note) => {
                const saved = await upsertNote(note);
                window.dispatchEvent(new Event(NOTES_CHANGED_EVENT));
                return saved;
              },
              artifacts: () => invoke("artifacts_list"),
              artifact: getArtifact,
              saveArtifact,
              postArtifact: async (sessionId, card) => {
                const latest = sessionPort.ref.current.find(
                  (session) => session.id === sessionId,
                );
                const anchor =
                  sourceTurnId ??
                  latest?.blocks
                    .slice()
                    .reverse()
                    .find((block) => block.role === "user")?.id;
                if (
                  !latest ||
                  !anchor ||
                  !latest.blocks.some((block) => block.id === anchor)
                )
                  throw new Error(
                    "The artifact's conversation turn is no longer available",
                  );
                const updated = recordArtifactCard(latest, anchor, card);
                sessionPort.ref.current = sessionPort.ref.current.map(
                  (session) =>
                    session.id === sessionId ? updated : session,
                );
                sessionPort.set(sessionPort.ref.current);
                if (!isHabitRun(sessionId)) await upsertSession(updated);
              },
              isMono: (id) => isMonoSession(id),
              isHabitRun: (id) => isHabitRun(id),
              monoOf: (id) => {
                const mono =
                  monoForSession(id) ?? findMono(habitRunMono(id) ?? "");
                return (
                  mono && {
                    id: mono.id,
                    projects: mono.projects,
                    showStartedSessionsInSidebar:
                      mono.showStartedSessionsInSidebar,
                    ...(mono.useSidebarFolders
                      ? {
                          folder: {
                            name: monoLook(mono).name,
                            color: mono.color,
                          },
                        }
                      : {}),
                  }
                );
              },
              habits: { load: loadHabits, update: updateHabits },
              agentFiles: (monoId) => loadMonoFiles(monoId),
              readAgentFile: (monoId, path) => readAgentFile(monoId, path),
              writeAgentFile: (monoId, path, text, hash) =>
                writeAgentFile(monoId, path, text, hash),
            },
          );
          receipts.current.remember(key, { signature, promise });
          void promise.catch(() => receipts.current.forget(key, promise));
          return promise;
        };
        void handle()
          .then(
            (result) =>
              respond.respond(payload.id, { ok: true, result }),
            (error: unknown) =>
              respond.respond(payload.id, {
                ok: false,
                error: error instanceof Error ? error.message : String(error),
              }),
          )
          .catch(respond.onError);
      },
    );
    return () => {
      void listening.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, []);
}
