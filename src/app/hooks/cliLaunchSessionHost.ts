import { flushSync } from "react-dom";
import type {
  AgentAppHost,
  AppSessionListing,
} from "../../features/agent-app/model/agentApp";
import { sessionConversationPage } from "../../features/agent-app/model/sessionConversation";
import { readMonoConversation } from "../../features/monos/model/monoConversation";
import { isMonoSession } from "../../features/monos/model/mono";
import { isHabitRun } from "../../features/monos/model/monoHabits";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { sameProjectPath } from "../../features/projects/model/recents";
import {
  getSession,
  listSessionsByProject,
} from "../../features/sessions/data/sessionStore";
import { resolveModel } from "../../features/sessions/model/models";
import { sessionDraftBlock } from "../../features/sessions/model/session";
import { submitWithSettlement } from "../model/managedSubmission";
import type { CliLaunchContext } from "./cliLaunchPorts";

/**
 * The session half of the CLI host: starting sessions, listing and reading
 * them, and the follow-up/draft/lifecycle operations the CLI may request.
 */
export function createCliLaunchSessionHost(
  context: CliLaunchContext,
): Pick<
  AgentAppHost,
  | "start"
  | "sessions"
  | "session"
  | "readConversation"
  | "send"
  | "draft"
  | "stop"
  | "remove"
> {
  const {
    source,
    sessions: sessionPort,
    launch: launcher,
    lifecycle,
    canAccessProject,
    tracking,
  } = context;
  const { rememberSession, monitorCompletion, dismissCompletion } = tracking;

  return {
    start: async (launch, id, placement, notifyMonoId) => {
      const rememberLaunch = () => {
        const created =
          sessionPort.ref.current.find((session) => session.id === id) ??
          existing;
        rememberSession({
          sessionId: id,
          cwd: created?.cwd ?? launch.cwd,
          title: created?.title ?? launch.prompt.trim().slice(0, 300),
          harness: created?.harness ?? launch.harness,
          model:
            created?.model ?? resolveModel(launch.harness, launch.model).id,
        });
      };
      const open = sessionPort.ref.current.find((session) => session.id === id);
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
        existing?.blocks.some((block) => block.role === "user" && !block.draft)
      ) {
        rememberLaunch();
        return;
      }
      if (existing && sessionDraftBlock(existing))
        throw new Error("Session ID already has a different draft");
      const onSettled = notifyMonoId
        ? monitorCompletion(notifyMonoId, id, id, launch.cwd, launch.prompt)
        : undefined;
      try {
        // Started sessions wait in the sidebar, under the session that started
        // them, until the user opens one. Only an explicit split, or a reveal
        // from a regular session, puts one in the workspace.
        await launcher.start(
          launch,
          id,
          placement,
          onSettled,
          !!placement || (!isMonoSession(source.id) && launch.reveal),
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
        sessionPort.ref.current.find((session) => session.id === id) ??
        (await getSession(id));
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
          sessionPort.ref.current.find((session) => session.id === id) ??
          target;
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
          throw new Error("Request ID was already used with another prompt");
        if (previous.draft)
          throw new Error("Request ID belongs to an unsent draft");
        rememberFollowUp();
        return { alreadySubmitted: true };
      }
      if (target.busy)
        throw new Error("Session is busy; try again when it finishes");
      if (sessionDraftBlock(target))
        throw new Error("Session already has a draft; send or remove it first");
      const onSettled = notifyMonoId
        ? monitorCompletion(notifyMonoId, id, requestId, target.cwd, prompt)
        : undefined;
      const accepted = onSettled
        ? await submitWithSettlement({
            submit: (onSettled) =>
              sessionPort.submit(id, prompt, [], {
                appRequestId: requestId,
                onSettled,
              }),
            onSettled,
            rejectionMessage: "The monitored follow-up could not start.",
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
          throw new Error("Request ID was already used with another prompt");
        return { alreadySaved: true, draft: !!previous.draft };
      }
      if (target.busy)
        throw new Error("Session is busy; try again when it finishes");
      if (sessionDraftBlock(target))
        throw new Error("Session already has a draft; send or remove it first");
      const saved = flushSync(() =>
        sessionPort.saveDraft(id, prompt, [], requestId),
      );
      if (!saved) throw new Error("Session could not accept a draft");
      return { alreadySaved: false, draft: true };
    },
    stop: async (id) => {
      if (
        lifecycle.removing.current.has(id) ||
        lifecycle.switchingWorktrees.current.has(id)
      )
        throw new Error("Session is being removed or changing worktrees");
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
  };
}
