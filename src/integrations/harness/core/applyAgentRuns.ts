import type {
  AgentRunMeta,
  AgentStep,
  Session,
} from "../../../features/sessions/model/session";
import type { Translate } from "../../../shared/lib/locale";
import { mergeToolPreview } from "./preview";
import { capToolDetail, enTranslate, samePreview } from "./applyHelpers";
import type { HarnessEvent } from "./types";

/**
 * How much of a subagent's trail the parent keeps. A delegated run can be
 * thousands of calls long; the transcript only ever shows a window of it, and
 * an unbounded array would grow the saved session without bound.
 */
const MAX_AGENT_STEPS = 300;

const MAX_AGENT_STEP_CHARS = 2_000;

/**
 * Tie a provider's child session to the spawn call that opened it. OpenCode
 * reports the call id itself; a provider may report only the child session id, so the
 * mapping has to live on the run until the finish event arrives. The newest
 * agent call without a child yet is the closest match the protocol allows.
 */
function beginAgentRun(
  session: Session,
  event: Extract<HarnessEvent, { type: "subagent.started" }>,
): Session {
  // Children start in the order their spawn calls were made but may not
  // name the call, so pair the first unclaimed Agent row in FIFO order. Walking
  // backwards swapped the rows when two subagents started in parallel.
  for (let index = 0; index < session.blocks.length; index += 1) {
    const block = session.blocks[index];
    if (block.tool?.kind !== "agent" || !block.tool.callId) continue;
    if (block.agentRun?.childSessionId) continue;
    const run = block.agentRun ?? { name: block.text, steps: [] };
    const blocks = session.blocks.slice();
    blocks[index] = {
      ...block,
      agentRun: {
        ...run,
        status: "running",
        childSessionId: event.childSessionId,
      },
    };
    return { ...session, blocks };
  }
  return session;
}

/** Close a subagent run the provider reported as finished. */
function finishAgentRun(
  session: Session,
  event: Extract<HarnessEvent, { type: "subagent.finished" }>,
): Session {
  const callId =
    event.callId ??
    session.blocks.find(
      (block) => block.agentRun?.childSessionId === event.childSessionId,
    )?.tool?.callId;
  if (!callId) return session;
  const index = session.blocks.findIndex(
    (block) => block.tool?.callId === callId,
  );
  if (index < 0) return session;
  const block = session.blocks[index];
  if (!block.agentRun) return session;
  const status = event.status === "ok" ? "completed" : "failed";
  const summary = event.lastMessage?.trim();
  if (
    block.agentRun.status === status &&
    (!summary || summary === block.agentRun.summary)
  ) {
    return session;
  }
  const blocks = session.blocks.slice();
  blocks[index] = {
    ...block,
    agentRun: {
      ...block.agentRun,
      status,
      ...(summary ? { summary } : {}),
    },
  };
  return { ...session, blocks };
}

/**
 * Mirrors one subagent action onto its parent Agent tool block. Steps merge by
 * provider id, so a call that starts pending and later completes stays one row
 * instead of appearing twice.
 */
function recordAgentStep(
  session: Session,
  event: Extract<HarnessEvent, { type: "agent.step" }>,
  tr: Translate = enTranslate,
): Session {
  const index = session.blocks.findIndex(
    (block) =>
      (event.callId != null && block.tool?.callId === event.callId) ||
      (event.childSessionId != null &&
        block.agentRun?.childSessionId === event.childSessionId),
  );
  if (index < 0) return session;
  const prev = session.blocks[index];
  const text = capAgentStepText(event.text);
  // A tool step earns a row on its label alone; prose with nothing in it does
  // not.
  if (!text && event.kind !== "tool") return session;

  const run = prev.agentRun;
  const detail = capToolDetail(event.detail);
  const step: AgentStep = {
    id: event.stepId,
    kind: event.kind,
    text,
    ...(event.toolKind ? { toolKind: event.toolKind } : {}),
    ...(event.status ? { status: event.status } : {}),
    ...(detail ? { detail } : {}),
    ...(event.preview ? { preview: event.preview } : {}),
  };

  const at = run?.steps.findIndex((entry) => entry.id === event.stepId) ?? -1;
  let steps: AgentStep[];
  if (run && at >= 0) {
    const existing = run.steps[at];
    steps = run.steps.slice();
    steps[at] = {
      ...existing,
      ...step,
      // A completion carries the result, not the request: keep the label the
      // call announced itself with rather than letting the result rename it.
      text: text || existing.text,
      preview: mergeToolPreview(event.preview, existing.preview),
    };
  } else {
    steps = [...(run?.steps ?? []), step];
    if (steps.length > MAX_AGENT_STEPS) {
      steps = steps.slice(steps.length - MAX_AGENT_STEPS);
    }
  }

  const next: AgentRunMeta = {
    ...(run?.model ? { model: run.model } : {}),
    name:
      event.agentName ||
      run?.name ||
      prev.tool?.title ||
      prev.text ||
      tr("transcript.verb.subagent"),
    ...((event.agentType ?? run?.agentType)
      ? { agentType: event.agentType ?? run?.agentType }
      : {}),
    // Any step means the child is alive, whatever happened to the spawn call.
    status: "running" as const,
    ...(run?.childSessionId
      ? { childSessionId: run.childSessionId }
      : {}),
    ...(run?.summary ? { summary: run.summary } : {}),
    steps,
  };
  if (run && sameAgentRun(run, next)) return session;
  const blocks = session.blocks.slice();
  blocks[index] = { ...prev, agentRun: next };
  return { ...session, blocks };
}

function sameAgentRun(a: AgentRunMeta, b: AgentRunMeta): boolean {
  if (
    a.name !== b.name ||
    a.agentType !== b.agentType ||
    a.model !== b.model ||
    a.status !== b.status ||
    a.childSessionId !== b.childSessionId ||
    a.summary !== b.summary
  )
    return false;
  if (a.steps.length !== b.steps.length) return false;
  return a.steps.every((step, index) => sameAgentStep(step, b.steps[index]));
}

function sameAgentStep(a: AgentStep, b: AgentStep): boolean {
  return (
    a.id === b.id &&
    a.kind === b.kind &&
    a.text === b.text &&
    a.toolKind === b.toolKind &&
    a.status === b.status &&
    a.detail === b.detail &&
    samePreview(a.preview, b.preview)
  );
}

function capAgentStepText(value: string): string {
  const text = value.trim();
  if (text.length <= MAX_AGENT_STEP_CHARS) return text;
  return `${text.slice(0, MAX_AGENT_STEP_CHARS)}\u2026`;
}

export { beginAgentRun, finishAgentRun, recordAgentStep };
