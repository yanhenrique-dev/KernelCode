import type { CiRepairRequest } from "../../features/inbox/model/ciRepair";
import type { NoteComposerCard } from "../../features/notes";
import type { FollowUpBehavior } from "../../features/settings/model/prefs";
import type { HandoffComposerCard } from "../../features/sessions/model/handoff";
import type { OrchestrationProposal } from "../../features/orchestration/model/orchestrationPlan";
import type { ControlOutcome } from "../../features/orchestration/model/orchestration";
import type {
  Attachment,
  Block,
  ComposerTurnOptions,
  PlanBuildTarget,
  SecondOpinionMeta,
} from "../../features/sessions/model/session";
import type { SubmissionAcceptance } from "./submissionAcceptance";

export type SubmitOptions = ComposerTurnOptions & {
  ciRepair?: CiRepairRequest;
  /** Saved alongside the user turn; does not replace the submitted prompt. */
  ciContext?: string;
  secondOpinion?: SecondOpinionMeta;
  followUpBehavior?: FollowUpBehavior;
  noteCard?: NoteComposerCard;
  handoffCard?: HandoffComposerCard;
  queuedMessageId?: string;
  planBlockId?: string;
  buildTarget?: PlanBuildTarget;
  managed?: boolean;
  orchestrationRetry?: OrchestrationProposal;
  appRequestId?: string;
  monoSessionCompletion?: Block["monoSessionCompletion"];
  onSettled?: (outcome: ControlOutcome) => void;
  /** Generate a fresh title even when this is not the session's first turn. */
  refreshTitle?: boolean;
  /** Internal guard for the retry after resolving a renamed project. */
  projectLocationReady?: boolean;
};

export type Submit = (
  sessionId: string,
  text: string,
  attachments?: Attachment[],
  options?: SubmitOptions,
) => SubmissionAcceptance;
