import { worktreeFocus } from "../../features/source-control/model/worktreeFocus";
import {
  noteCardMeta,
  type NoteComposerCard,
  type NoteCardMeta,
} from "../../features/notes";
import { dropContextWindow } from "../../features/sessions/model/contextUsage";
import { planComposerSwitch } from "../../features/sessions/model/handoff";
import {
  mergeModelSettings,
  resolveModel,
} from "../../features/sessions/model/models";
import {
  HARNESS_LABEL,
  formatSessionTitle,
  sessionDisplayTitle,
  type HarnessId,
  type PlanBuildTarget,
  type PlanStatus,
  type SecondOpinionMeta,
  type Session,
} from "../../features/sessions/model/session";
import { trNow } from "./localeNow";

/** Mark a plan block's status without touching the rest of the turn. */
export function withPlanStatus(
  session: Session,
  blockId: string,
  status: PlanStatus,
): Session {
  return {
    ...session,
    blocks: session.blocks.map((block) =>
      block.id === blockId && block.role === "plan"
        ? {
            ...block,
            plan: { ...(block.plan ?? { status: "ready" }), status },
          }
        : block,
    ),
  };
}

/**
 * The provider switch a submission carries. A blocked switch arms
 * `pendingSwitch`; a revert restores the previous provider identity.
 */
export function withPlanBuildTarget(
  session: Session,
  target: PlanBuildTarget,
): Session {
  const resolved = resolveModel(target.harness, target.model);
  const modelSettings = mergeModelSettings(resolved, target.modelSettings);
  const plan = planComposerSwitch(session, target.harness);
  const next = withHarnessChoice(
    session,
    target.harness,
    resolved.id,
    modelSettings,
  );

  if (plan.kind === "arm") {
    return { ...next, pendingSwitch: plan.pending };
  }
  if (plan.kind === "revert") {
    return {
      ...next,
      pendingSwitch: undefined,
      ...(plan.restoreProviderSessionId
        ? { providerSessionId: plan.restoreProviderSessionId }
        : { providerSessionId: undefined }),
      ...(plan.restoreProviderAccountId
        ? { providerAccountId: plan.restoreProviderAccountId }
        : { providerAccountId: undefined }),
    };
  }
  if (plan.kind === "empty") {
    return { ...next, pendingSwitch: undefined };
  }
  return next;
}

/** Adopt a provider and model while keeping the conversation when possible. */
export function withHarnessChoice(
  session: Session,
  harness: HarnessId,
  model: string,
  modelSettings: Record<string, string>,
): Session {
  return {
    ...session,
    harness,
    model,
    modelSettings,
    title:
      session.blocks.length === 0
        ? HARNESS_LABEL[harness]
        : formatSessionTitle(
            harness,
            sessionDisplayTitle(session.title, session.harness, trNow),
          ),
    ...(session.model === model
      ? {}
      : { context: dropContextWindow(session.context) }),
    ...(session.harness === harness
      ? {}
      : { providerSessionId: undefined, providerAccountId: undefined }),
  };
}

/**
 * Last assistant text of the current turn. Queued messages and a later user
 * block end the search, so the answer belongs to the prompt that asked it.
 */
export function lastAssistantTextInTurn(session: Session): string {
  for (let index = session.blocks.length - 1; index >= 0; index -= 1) {
    const block = session.blocks[index];
    if (session.queuedMessages?.some((message) => message.blockId === block.id))
      continue;
    if (block.role === "user") return "";
    if (block.role === "assistant" && block.text.trim()) return block.text;
  }
  return "";
}

/**
 * Whether a completed turn should say it produced no text. A tool-only turn is
 * valid, but leaving the transcript with just a timer reads as a lost answer.
 */
export function turnNeedsNoResponseNotice(
  session: Session,
  providerFailed: boolean,
): boolean {
  if (providerFailed) return false;
  let lastUser = -1;
  for (let index = 0; index < session.blocks.length; index += 1) {
    if (session.blocks[index].role === "user") lastUser = index;
  }
  if (lastUser >= 0) {
    const after = session.blocks.slice(lastUser + 1);
    if (
      after.some(
        (block) => block.role === "system" && block.notice === "interrupt",
      )
    ) {
      return false;
    }
  }
  return !lastAssistantTextInTurn(session).trim();
}

/** Cards that ride along with a user turn. */
export function userTurnCards(
  noteCard: NoteComposerCard | undefined,
  secondOpinion?: SecondOpinionMeta,
): { secondOpinion?: SecondOpinionMeta; noteCard?: NoteCardMeta } | undefined {
  if (!noteCard && !secondOpinion) return undefined;
  return {
    ...(secondOpinion ? { secondOpinion } : {}),
    ...(noteCard ? { noteCard: noteCardMeta(noteCard) } : {}),
  };
}

/** The checkout a project's changes live in, when a worktree has focus. */
export function currentWorkspace(project: string): string {
  return worktreeFocus(project)?.path ?? project;
}
