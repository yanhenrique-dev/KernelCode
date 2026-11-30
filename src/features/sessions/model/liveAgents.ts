import { composeToolTitle } from "../../../integrations/harness/core/preview";
import { isInFlightSession } from "./inFlight";
import {
  isThinkingBlock,
  lastActivityBlock,
  needsApproval,
} from "./transcriptActivity";
import { displayPath } from "../../../shared/lib/paths";
import {
  sessionDisplayTitle,
  type Block,
  type HarnessId,
  type Session,
} from "./session";
import { t as translate, type Translate } from "../../../shared/lib/locale";
import { formatElapsed } from "../../../shared/lib/duration";
const enTranslate: Translate = (key, vars) => translate("en", key, vars);

export type LiveAgent = {
  id: string;
  cwd: string;
  title: string;
  harness: HarnessId;
  activity: string;
  startedAt?: number;
  durationMs?: number;
  needsApproval: boolean;
  done: boolean;
};

/** Inbox discussions and orchestration workers have their own panels and
 * never appear as live agents. */
export function isLiveAgentSession(
  session: Pick<Session, "inboxAsk" | "orchestrationLeadId">,
): boolean {
  return !session.inboxAsk && !session.orchestrationLeadId;
}

export function liveAgentsFromSessions(
  sessions: Session[],
  unseenFinishedIds: ReadonlySet<string> = new Set(),
  excludedIds: ReadonlySet<string> = new Set(),
  tr: Translate = enTranslate,
): LiveAgent[] {
  return sessions
    .filter(
      (session) =>
        !excludedIds.has(session.id) &&
        isLiveAgentSession(session) &&
        (isInFlightSession(session) || unseenFinishedIds.has(session.id)),
    )
    .map((session) =>
      toLiveAgent(session, unseenFinishedIds.has(session.id), tr),
    )
    .sort(compareLiveAgents);
}

export function formatLiveElapsed(startedAt: number, now: number): string {
  return formatElapsed(now - startedAt);
}

function toLiveAgent(
  session: Session,
  unseenFinished: boolean,
  tr: Translate = enTranslate,
): LiveAgent {
  const pending = session.blocks.find(needsApproval);
  const pendingQuestion = session.pendingQuestion;
  const done = unseenFinished && !isInFlightSession(session);
  const activityBlock = pending ?? lastActivityBlock(session.blocks);
  const live = !done;
  return {
    id: session.id,
    cwd: session.cwd,
    title: sessionDisplayTitle(session.title, session.harness, tr),
    harness: session.harness,
    activity: done
      ? tr("card.live.done")
      : pendingQuestion
        ? pendingQuestion.title ||
          pendingQuestion.questions[0]?.prompt ||
          tr("form.question.title")
        : activityLabel(activityBlock, session.cwd, tr, live),
    startedAt: turnStartedAt(session.blocks),
    durationMs: done ? turnDurationMs(session.blocks) : undefined,
    needsApproval: Boolean(pending) || Boolean(pendingQuestion),
    done,
  };
}

function compareLiveAgents(a: LiveAgent, b: LiveAgent): number {
  if (a.needsApproval !== b.needsApproval) return a.needsApproval ? -1 : 1;
  if (a.done !== b.done) return a.done ? 1 : -1;
  return (
    (a.startedAt ?? Number.MAX_SAFE_INTEGER) -
    (b.startedAt ?? Number.MAX_SAFE_INTEGER)
  );
}

function turnStartedAt(blocks: Block[]): number | undefined {
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (blocks[i].role === "user") return blocks[i].startedAt;
  }
  return undefined;
}

function turnDurationMs(blocks: Block[]): number | undefined {
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (blocks[i].role === "user") return blocks[i].durationMs;
  }
  return undefined;
}

function activityLabel(
  block: Block | undefined,
  cwd: string,
  tr: Translate = enTranslate,
  live = false,
): string {
  if (!block) {
    return live ? tr("transcript.thinking") : tr("transcript.working_cap");
  }
  if (isThinkingBlock(block)) return tr("transcript.thinking");
  if (block.role === "assistant") return tr("work.writing_reply");
  if (block.role === "handoff" && block.handoff?.status === "preparing") {
    return tr("transcript.preparing_handoff");
  }
  const preview = block.tool?.preview;
  const path = preview?.path
    ? displayPath(preview.path, cwd)
    : preview?.fileName;
  return (
    composeToolTitle({
      kind: block.tool?.kind,
      title: block.text || block.tool?.title,
      path,
      query: preview?.query,
      previewKind: preview?.kind,
      cwd,
    }) || tr("transcript.working_cap")
  );
}
