import type { Dispatch, RefObject, SetStateAction } from "react";
import type {
  AgentAppHost,
  AppSessionPlacement,
} from "../../features/agent-app/model/agentApp";
import type { MonoSessionCompletionBatches } from "../../features/monos/model/monoSessionCompletion";
import type { ControlOutcome } from "../../features/orchestration/model/orchestration";
import type {
  Attachment,
  MonoSpawnedSession,
  Session,
} from "../../features/sessions/model/session";
import type { SessionLaunch } from "../../features/sessions/model/sessionLaunch";
import type { Submit } from "../model/submission";
import type { SubmissionAcceptance } from "../model/submissionAcceptance";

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

/** A completion callback that also carries the acceptance decision. */
export type CliLaunchCompletion = ((outcome: ControlOutcome) => void) & {
  accept: () => void;
  discard: () => void;
};

export type CliLaunchTracking = {
  rememberSession(entry: MonoSpawnedSession): void;
  monitorCompletion(
    monoId: string,
    sessionId: string,
    requestId: string,
    project: string,
    prompt: string,
  ): CliLaunchCompletion;
  dismissCompletion(sessionId: string): void;
};

/** Everything one request needs, frozen when the request is dispatched. */
export type CliLaunchContext = {
  source: Session;
  sessions: CliLaunchPorts["sessions"];
  launch: CliLaunchPorts["launch"];
  lifecycle: CliLaunchPorts["lifecycle"];
  worktrees: CliLaunchPorts["worktrees"];
  canAccessProject: (cwd: string) => boolean;
  sourceTurnId: string | undefined;
  tracking: CliLaunchTracking;
};
