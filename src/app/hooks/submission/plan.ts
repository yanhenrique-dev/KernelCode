import type { Dispatch, SetStateAction } from "react";
import { trNow } from "../../model/localeNow";
import type { SubmitOptions } from "../../model/submission";
import { resolveModel } from "../../../features/sessions/model/models";
import {
  proposalBlock,
  type OrchestrationProposal,
} from "../../../features/orchestration/model/orchestrationPlan";
import { isNativeCommandPrompt } from "../../../features/skills/model/skills";
import { isMonoSession } from "../../../features/monos/model/mono";
import {
  loadMonoRotation,
  planRotation,
  rotationReason,
} from "../../../features/monos/model/monoRotation";
import { composeNoteMessage } from "../../../features/notes";
import { displayAttachments } from "../../../features/sessions/model/attachments";
import {
  handoffTurnCard,
  pendingComposerSwitch,
  pendingHandoff,
} from "../../../features/sessions/model/handoff";
import {
  consumeOperatorCommand,
  operatorEnabledInThread,
} from "../../../features/sessions/model/operatorCommand";
import {
  HARNESS_LABEL,
  canReplaceSessionTitle,
  sessionWorkCwd,
  titleFromPrompt,
  type Attachment,
  type PendingHarnessSwitch,
  type Session,
} from "../../../features/sessions/model/session";
import { SECOND_OPINION_TITLE } from "../../../features/sessions/model/secondOpinion";
import { isLiveHarness } from "../../../integrations/harness";
import { userTurnCards } from "../../model/submissionFacts";
import type { NoteComposerCard } from "../../../features/notes";
import { markInternalCards } from "./managed";
import type {
  SubmissionCandidate,
  SubmissionClassification,
  SubmissionPlan,
} from "./types";

/**
 * Decide the prompt shape before any queue is touched: mode, Mono identity,
 * operator access and the text actually handed to the harness.
 */
export function classifySubmission(input: {
  session: Session;
  text: string;
  options: SubmitOptions | undefined;
  noteCard: NoteComposerCard | undefined;
}): SubmissionClassification {
  const { session, text, options, noteCard } = input;
  const intent = options?.intent ?? "default";
  const initialWorkCwd = sessionWorkCwd(session);
  const createDraftWorktree =
    !session.worktreeCwd && session.workspaceMode === "worktree";
  const submittedText =
    intent === "build" ? trNow("session.auto_message.build_plan") : text;
  const operatorCommand = consumeOperatorCommand(submittedText);
  const mono = isMonoSession(session.id);
  const queuedMonoMessage =
    mono && options?.queuedMessageId
      ? session.queuedMessages?.find(
          (message) => message.id === options.queuedMessageId,
        )
      : undefined;
  const operatorAccess =
    operatorCommand.matched || mono || operatorEnabledInThread(session.blocks);
  const monoFirstTurn =
    mono &&
    !session.blocks.some((block) => block.role === "user" && !block.draft);
  const promptText = operatorCommand.matched
    ? operatorCommand.text.trim() || trNow("operator.cli.explain")
    : submittedText;
  const rawCommand =
    !operatorCommand.matched &&
    isNativeCommandPrompt(submittedText, session.harness);
  const ciContext = options?.ciRepair?.prompt ?? options?.ciContext;
  const harnessText =
    options?.ciRepair?.prompt ??
    (rawCommand ? submittedText : composeNoteMessage(noteCard, promptText));

  return {
    intent,
    submittedText,
    operatorCommand,
    mono,
    queuedMonoMessage,
    operatorAccess,
    monoFirstTurn,
    promptText,
    rawCommand,
    ciContext,
    harnessText,
    pendingSwitch: pendingComposerSwitch(session),
    initialWorkCwd,
    createDraftWorktree,
  };
}

/** Everything the optimistic turn and the runner need from the prompt. */
export function buildSubmissionPlan(input: {
  candidate: SubmissionCandidate;
  classification: SubmissionClassification;
  options: SubmitOptions | undefined;
  attachments: Attachment[];
}): SubmissionPlan {
  const { candidate, classification, options, attachments } = input;
  const { current, draftBlock, noteCard, handoffCard } = candidate;
  const isFirstTurn = current.blocks.length === 0;
  const placeholderTitle =
    canReplaceSessionTitle(
      current.title,
      current.harness,
      HARNESS_LABEL[current.harness],
    ) || !!draftBlock;
  const titleSeed =
    isFirstTurn &&
    !current.inboxCard &&
    !current.noteCard &&
    placeholderTitle
      ? titleFromPrompt(
          classification.operatorCommand.matched
            ? classification.promptText
            : classification.submittedText,
          current.harness,
          attachments,
        )
      : current.title;
  const visible = displayAttachments(attachments);
  const card =
    options?.secondOpinion ??
    (handoffCard ? handoffTurnCard(handoffCard) : undefined);
  const visibleText = classification.operatorCommand.matched
    ? classification.promptText
    : card?.kind === "handoff"
      ? classification.submittedText
      : card
        ? SECOND_OPINION_TITLE
        : classification.submittedText;
  const live = isLiveHarness(current.harness);

  return {
    ...classification,
    noteCard,
    handoffCard,
    isFirstTurn,
    placeholderTitle,
    titleSeed,
    visible,
    card,
    visibleText,
    cards: markInternalCards(
      {
        ...(classification.rawCommand
          ? undefined
          : userTurnCards(noteCard, card)),
        ...(classification.ciContext
          ? { ciContext: classification.ciContext }
          : {}),
        ...(classification.operatorCommand.matched
          ? { kernelcode: true }
          : {}),
        ...(classification.intent === "plan" ||
        classification.intent === "orchestrate"
          ? { intent: classification.intent }
          : {}),
        ...(options?.appRequestId
          ? { appRequestId: options.appRequestId }
          : {}),
      },
      options,
    ),
    live,
    queuedHandoff:
      live && !classification.pendingSwitch ? pendingHandoff(current) : null,
  };
}

/** The proposal row exists while the orchestrator plans its tasks. */
export function buildProposalDraft(input: {
  proposalId: string;
  sessionId: string;
  session: Session;
  checkoutCwd: string;
  request: string;
}): OrchestrationProposal {
  return {
    version: 1,
    leadId: input.sessionId,
    cwd: input.session.cwd,
    checkoutCwd: input.checkoutCwd,
    request: input.request,
    author: {
      harness: input.session.harness,
      model: input.session.model,
      name: resolveModel(input.session.harness, input.session.model).name,
    },
    settings: { choices: [], maxWorkers: 2 },
    status: "planning",
    title: trNow("app.orchestration_plan"),
    summary: "",
    tasks: [],
  };
}

/** Show the plan row before the provider starts answering. */
export function insertProposalDraft(input: {
  sessionId: string;
  proposalId: string;
  draft: OrchestrationProposal;
  setSessions: Dispatch<SetStateAction<Session[]>>;
}): void {
  input.setSessions((prev) =>
    prev.map((session) =>
      session.id === input.sessionId
        ? {
            ...session,
            blocks: [
              ...session.blocks,
              proposalBlock(input.proposalId, input.draft),
            ],
          }
        : session,
    ),
  );
}

/**
 * The Mono's chat never ends, but its provider session eventually does.
 * Plan the rotation after the project gate has settled the checkout.
 */
export function planMonoRotation(input: {
  sessionId: string;
  session: Session;
  mono: boolean;
  pendingSwitch: PendingHarnessSwitch | null;
  editedResend: SubmissionCandidate["editedResend"];
}): ReturnType<typeof planRotation> | undefined {
  if (!input.mono || input.pendingSwitch || input.editedResend) return undefined;
  const reason = rotationReason(input.session);
  return reason
    ? planRotation(
        input.session.blocks,
        loadMonoRotation(input.sessionId),
        reason,
        Date.now(),
      )
    : undefined;
}
