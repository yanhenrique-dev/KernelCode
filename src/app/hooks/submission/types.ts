import type { Dispatch, RefObject, SetStateAction } from "react";
import type { EditedResendAttempt, EditedResendCoordinator } from "../../../features/sessions/model/editLastTurn";
import type { HarnessEvent } from "../../../integrations/harness";
import type { HarnessEventQueue } from "../../model/harnessFlush";
import type { Submit } from "../../model/submission";
import type { synchronizeProjectLocation } from "../../../features/projects/data/projectLocation";
import type { useWorkspaceNavigation } from "../useWorkspaceNavigation";
import type { HandoffComposerCard } from "../../../features/sessions/model/handoff";
import type {
  Attachment,
  Block,
  HarnessId,
  PendingHarnessSwitch,
  QueuedMessage,
  SecondOpinionMeta,
  Session,
  TurnIntent,
} from "../../../features/sessions/model/session";
import type { NoteComposerCard } from "../../../features/notes";

export type SessionSubmitDeps = {
  state: {
    sessionsRef: RefObject<Session[]>;
    setSessions: Dispatch<SetStateAction<Session[]>>;
  };
  refs: {
    activeSessionIdRef: RefObject<string | undefined>;
    removingSessionIds: RefObject<Set<string>>;
    removingWorktreePaths: RefObject<Set<string>>;
    switchingWorktrees: RefObject<Map<string, string>>;
    stopSettlingRef: RefObject<Map<string, Promise<unknown>>>;
    turnGen: RefObject<Map<string, number>>;
    projectLocationSyncs: RefObject<
      Map<string, ReturnType<typeof synchronizeProjectLocation>>
    >;
  };
  flows: {
    applyProjectLocationChange: (from: string, to: string) => Promise<void>;
    dismissNoticesForContinuedSession: (sessionId: string) => void;
    enqueueHarnessEvent: HarnessEventQueue["enqueue"];
    flushHarnessEvents: HarnessEventQueue["flush"];
    submitAfterProjectSyncRef: RefObject<Submit>;
  };
  editing: { editedResends: EditedResendCoordinator };
  workspace: {
    workspaceNavigation: ReturnType<typeof useWorkspaceNavigation>;
    workspacePins: RefObject<Map<string, string>>;
  };
  helpers: {
    trackSessionEdits: (
      sessionId: string,
      cwd: string,
      event: HarnessEvent,
    ) => void;
    nudgeWorkspace: (cwd?: string) => void;
    nudgeOpenEditors: (event: HarnessEvent, cwd: string) => void;
  };
};

/** What the gate resolved from the submission request and stored session. */
export type SubmissionCandidate = {
  current: Session;
  draftBlock: Block | undefined;
  editedResend: EditedResendAttempt | undefined;
  editedProviderTurnId: string | undefined;
  intent: TurnIntent;
  approvedPlan: Block | undefined;
  noteCard: NoteComposerCard | undefined;
  handoffCard: HandoffComposerCard | undefined;
};

export type OperatorCommand = {
  text: string;
  matched: boolean;
};

/**
 * Prompt facts that only depend on the request and the session snapshot.
 * Everything here is decided before any queue or provider side effect.
 */
export type SubmissionClassification = {
  intent: TurnIntent;
  submittedText: string;
  operatorCommand: OperatorCommand;
  mono: boolean;
  queuedMonoMessage: QueuedMessage | undefined;
  operatorAccess: boolean;
  monoFirstTurn: boolean;
  promptText: string;
  rawCommand: boolean;
  ciContext: string | undefined;
  harnessText: string;
  pendingSwitch: PendingHarnessSwitch | null;
  initialWorkCwd: string;
  createDraftWorktree: boolean;
};

/** Fields that ride along with the optimistic user block. */
export type UserTurnCards = Pick<
  Block,
  | "secondOpinion"
  | "noteCard"
  | "ciContext"
  | "kernelcode"
  | "intent"
  | "appRequestId"
  | "internal"
  | "monoSessionCompletion"
>;

export type SubmissionPlan = SubmissionClassification & {
  noteCard: NoteComposerCard | undefined;
  handoffCard: HandoffComposerCard | undefined;
  isFirstTurn: boolean;
  placeholderTitle: boolean;
  titleSeed: string;
  visible: Attachment[];
  card: SecondOpinionMeta | undefined;
  visibleText: string;
  cards: UserTurnCards;
  live: boolean;
  queuedHandoff: {
    from: HarnessId;
    to: HarnessId;
    text: string;
  } | null;
};


