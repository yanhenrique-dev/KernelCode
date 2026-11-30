import type { SessionPaneProps } from "../../sessions/ui/SessionPane";
import type {
  Attachment,
  Block,
  HarnessId,
  RuntimeMode,
  Session,
  WorkspaceMode,
} from "../../sessions/model/session";
import type { ReactNode } from "react";
import { remotePath } from "./remoteProjects";
import type {
  CommandReceipt,
  HostCommand,
  HostSession,
  RemoteProvider,
} from "./protocol";

export type RemoteCommandRunner = (
  command: HostCommand,
) => Promise<CommandReceipt | undefined>;

export type RemoteDispatchStatus = {
  pending: HostCommand | undefined;
  busy: boolean;
};

export type RemoteSessionOverrides = Partial<SessionPaneProps> & {
  remoteSession: boolean;
  remoteFeatures: { attachments: boolean; plan: boolean; draft: boolean };
  remoteSessionLoading: boolean;
  remoteSessionStarted: boolean;
  allowedModelHarnesses: readonly HarnessId[];
};

export type RemoteSessionProps = {
  /** The tab's local session, which provides its ID and new-session defaults. */
  shell: Session;
  visible: boolean;
  onSnapshot?: (shellId: string, snapshot?: HostSession) => void;
  onOpenFile: SessionPaneProps["onOpenFile"];
  onOpenDiff: SessionPaneProps["onOpenDiff"];
  onOpenPlan: SessionPaneProps["onOpenPlan"];
  render: (overrides: RemoteSessionOverrides) => ReactNode;
};

export type RemoteConfiguration = {
  harness: RemoteProvider;
  model: string;
  settings: Record<string, string>;
  mode: RuntimeMode;
};

export type RemoteOptimisticTurn = {
  commandId: string;
  text: string;
  attachments: Attachment[];
  intent: "default" | "plan" | "build";
  draft?: boolean;
  draftBlockId?: string;
  planBlockId?: string;
  startedAt: number;
  turnModel: NonNullable<Block["turnModel"]>;
};

export type RemoteUnseenSend = Pick<
  RemoteOptimisticTurn,
  | "commandId"
  | "text"
  | "startedAt"
  | "turnModel"
  | "attachments"
  | "draftBlockId"
> & {
  sessionId: string;
};

export type RemoteStartingTurn = RemoteOptimisticTurn & { failed?: boolean };

export type RemoteSessionNoticeState = {
  text: string;
  detail?: string;
  alert: boolean;
  action?: { label: string; run: () => void };
};

export type RemoteSessionActivity = {
  activeSessionId?: string;
  unseenActive: boolean;
  startingActive: boolean;
  pendingSendActive: boolean;
  busy: boolean;
};

export function hostHasBlock(
  hostSession: Session | undefined,
  commandId: string,
): boolean {
  return !!hostSession?.blocks.some((block) => block.id === commandId);
}

/** What the transcript should show as in flight. A draft being sent is not a
 * running turn; an accepted command is no longer unconfirmed once the host
 * echoes its block. */
export function remoteSessionActivity({
  hostSession,
  pending,
  unseenSend,
  starting,
  activeSessionId,
}: {
  hostSession: Session | undefined;
  pending: HostCommand | undefined;
  unseenSend: RemoteUnseenSend | undefined;
  starting: RemoteStartingTurn | undefined;
  activeSessionId: string | undefined;
}): RemoteSessionActivity {
  const unseenActive =
    !!unseenSend &&
    unseenSend.sessionId === activeSessionId &&
    !hostHasBlock(hostSession, unseenSend.commandId);
  const startingActive =
    !!starting &&
    !starting.failed &&
    !hostHasBlock(hostSession, starting.commandId);
  const pendingSendActive =
    (pending?.type === "send" || pending?.type === "compact") &&
    pending.sessionId === activeSessionId &&
    !hostHasBlock(hostSession, pending.commandId);
  return {
    activeSessionId,
    unseenActive,
    startingActive,
    pendingSendActive,
    busy:
      !!hostSession?.busy ||
      unseenActive ||
      (startingActive && !starting?.draft) ||
      pendingSendActive,
  };
}

export function remoteSessionLeavingDrafts({
  removingDraft,
  activity,
  pending,
  unseenSend,
  starting,
}: {
  removingDraft: string | undefined;
  activity: RemoteSessionActivity;
  pending: HostCommand | undefined;
  unseenSend: RemoteUnseenSend | undefined;
  starting: RemoteStartingTurn | undefined;
}): Set<string> {
  const ids: Array<string | undefined> = [
    removingDraft,
    activity.startingActive ? starting?.draftBlockId : undefined,
    activity.pendingSendActive && pending?.type === "send"
      ? pending.draftBlockId
      : undefined,
    activity.unseenActive ? unseenSend?.draftBlockId : undefined,
  ];
  return new Set(ids.filter((id): id is string => !!id));
}

export function remoteSessionUnconfirmed({
  activity,
  pending,
  starting,
  unseenSend,
}: {
  activity: RemoteSessionActivity;
  pending: HostCommand | undefined;
  starting: RemoteStartingTurn | undefined;
  unseenSend: RemoteUnseenSend | undefined;
}): Block | undefined {
  if (activity.unseenActive && unseenSend)
    return {
      id: unseenSend.commandId,
      role: "user",
      text: unseenSend.text,
      attachments: unseenSend.attachments,
      startedAt: unseenSend.startedAt,
      turnModel: unseenSend.turnModel,
    };
  if (activity.pendingSendActive && pending)
    return {
      id: pending.commandId,
      role: "user",
      text: pending.type === "send" ? pending.text : "/compact",
    };
  if (activity.startingActive && starting)
    return {
      id: starting.commandId,
      role: "user",
      text: starting.text,
      attachments: starting.attachments,
      draft: starting.draft,
      startedAt: starting.startedAt,
      turnModel: starting.turnModel,
    };
  return undefined;
}

export type RemoteSessionProjectionInput = {
  shell: Session;
  hostSession: Session | undefined;
  environmentId: string;
  projectCwd: string;
  executionCwd: string;
  branch: string | undefined;
  configuration: RemoteConfiguration;
  draftWorkspaceMode: WorkspaceMode;
  draftWorktreeBase: string;
  busy: boolean;
  activity: RemoteSessionActivity;
  removingDraft?: string;
  pending?: HostCommand;
  starting?: RemoteStartingTurn;
  unseenSend?: RemoteUnseenSend;
};

export type RemoteSessionProjection = {
  session: Session;
  blocks: Block[];
  unconfirmed: Block | undefined;
  leavingDrafts: Set<string>;
};

export function projectRemoteSession({
  shell,
  hostSession,
  environmentId,
  projectCwd,
  executionCwd,
  branch,
  configuration,
  draftWorkspaceMode,
  draftWorktreeBase,
  busy,
  activity,
  removingDraft,
  pending,
  starting,
  unseenSend,
}: RemoteSessionProjectionInput): RemoteSessionProjection {
  const leavingDrafts = remoteSessionLeavingDrafts({
    removingDraft,
    activity,
    pending,
    unseenSend,
    starting,
  });
  const blocks: Block[] = (hostSession?.blocks ?? []).filter(
    (block) => !leavingDrafts.has(block.id),
  );
  const unconfirmed = remoteSessionUnconfirmed({
    activity,
    pending,
    starting,
    unseenSend,
  });
  const session: Session = {
    ...(hostSession ?? { title: shell.title, blocks: [] }),
    id: shell.id,
    cwd: remotePath(environmentId, projectCwd),
    worktreeCwd:
      executionCwd === projectCwd
        ? undefined
        : remotePath(environmentId, executionCwd),
    workspaceMode: hostSession ? undefined : draftWorkspaceMode,
    worktreeBase: hostSession ? undefined : draftWorktreeBase,
    branch: branch ?? hostSession?.branch,
    harness: configuration.harness,
    model: configuration.model,
    modelSettings: configuration.settings,
    runtimeMode: configuration.mode,
    busy,
    blocks: unconfirmed ? [...blocks, unconfirmed] : blocks,
  };
  return { session, blocks, unconfirmed, leavingDrafts };
}

/** The minimal host snapshot a locally accepted draft can show until the next
 * sync replaces it. */
export function remoteDraftSnapshot(input: {
  current: HostSession | undefined;
  shell: Session;
  sessionId: string;
  projectId: string;
  cwd: string;
  configuration: RemoteConfiguration;
  command: Extract<HostCommand, { type: "draft" }>;
  attachments: Attachment[];
}): HostSession {
  const { current, shell, sessionId, projectId, cwd, configuration, command } =
    input;
  const matching = current?.session.id === sessionId ? current : undefined;
  return {
    ...(matching ?? {
      projectId,
      revision: 0,
      updatedAt: Date.now(),
    }),
    status: "idle",
    session: {
      ...(matching ? matching.session : shell),
      id: sessionId,
      cwd,
      harness: configuration.harness,
      model: configuration.model,
      modelSettings: configuration.settings,
      runtimeMode: configuration.mode,
      busy: false,
      blocks: [
        ...(matching ? matching.session.blocks : []).filter(
          (block) => !block.draft && block.id !== command.commandId,
        ),
        {
          id: command.commandId,
          role: "user",
          text: command.text,
          draft: true,
          attachments: input.attachments,
        },
      ],
    },
  };
}
