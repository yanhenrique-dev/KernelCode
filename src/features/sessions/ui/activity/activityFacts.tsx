import {
  Bot,
  Minus,
  PenLine,
  Search,
  Terminal,
  Wrench,
} from "../../../../shared/ui/icons";
import { t as translate, type Translate } from "../../../../shared/lib/locale";
import type { AgentStep, Block, InterjectionMeta } from "../../model/session";
import {
  isFailedStatus,
  toolCallState,
  type ActivityPhaseKind,
} from "../../model/transcriptActivity";
import { ownStepBlock } from "../useToolDetail";

const enTranslate: Translate = (key, vars) => translate("en", key, vars);

/**
 * A mirrored step as the transcript block it stands for, so a subagent's trail
 * goes through the same rows — labels, file chips, diffs — as the main agent's.
 */
export function agentStepBlock(step: AgentStep, parentId: string): Block {
  if (step.kind !== "tool") {
    return {
      id: step.id,
      role: step.kind === "reasoning" ? "reasoning" : "assistant",
      text: step.text,
    };
  }
  const block: Block = {
    id: step.id,
    role: "tool",
    text: step.text,
    tool: {
      callId: step.id,
      title: step.text,
      ...(step.toolKind ? { kind: step.toolKind } : {}),
      ...(step.status ? { status: step.status } : {}),
      ...(step.detail ? { detail: step.detail } : {}),
      ...(step.detailOmitted ? { detailOmitted: true } : {}),
      ...(step.preview ? { preview: step.preview } : {}),
    },
  };
  return ownStepBlock(block, parentId, step.id);
}

/** What a delegated run is up to: its newest step, or how much it got through. */
/**
 * A run is counted, never narrated. Echoing the call in flight put a second
 * scrolling command line on every row — the shimmer on the name already says
 * the agent is working, and the count says how far it has got.
 */
export function subagentStatusLine(
  block: Block,
  steps: AgentStep[],
  t: Translate,
): string {
  if (toolCallState(block) === "rejected")
    return t("transcript.subagent_failed");
  const tools = steps.filter((step) => step.kind === "tool").length;
  if (tools === 0) return "";
  const count =
    tools === 1
      ? t("transcript.steps_one")
      : t("transcript.steps_other", { count: tools });
  // A step that failed inside a run that went on to finish still has to say so
  // here, or the row reads clean until someone opens the trail.
  const failed = steps.filter(
    (step) => step.kind === "tool" && isFailedStatus(step.status),
  ).length;
  if (!failed) return count;
  return `${count}, ${t("transcript.failed_one", { count: failed })}`;
}

/** Whether the line that titled a group has more in it than the header shows. */
export function ActivityPhaseIcon({
  kind,
  className = "",
}: {
  kind: ActivityPhaseKind;
  className?: string;
}) {
  const props = {
    "aria-hidden": true,
    className: `size-3.5 shrink-0 text-content/45 ${className}`,
    strokeWidth: 1.75,
  };
  if (kind === "edit") return <PenLine {...props} />;
  if (kind === "research") return <Search {...props} />;
  if (kind === "run") return <Terminal {...props} />;
  if (kind === "agent") return <Bot {...props} />;
  if (kind === "think") return null;
  if (kind === "other") return <Wrench {...props} />;
  return <Minus {...props} />;
}

/**
 * The subagent tool returns launch instructions to the parent, not an answer:
 * "The subagent is working in the background (sessionID: …)". It is agent-only
 * prose and must not read as the run's report in the transcript.
 */
const SUBAGENT_BACKGROUND_START =
  /subagent is working in the background \(sessionID:/i;
const SUBAGENT_BACKGROUND_END =
  /you will receive a .*message when it goes idle/i;

export function isSubagentBackgroundNotice(text: string): boolean {
  return (
    SUBAGENT_BACKGROUND_START.test(text) && SUBAGENT_BACKGROUND_END.test(text)
  );
}

/** The label and severity chrome an interjection wears, wherever it sits. */
export function interjectionChrome(
  meta: InterjectionMeta,
  tr: Translate = enTranslate,
): {
  label: string;
  severityText?: string;
  severityClass: string;
} {
  const label =
    meta.customType === "advisor"
      ? tr("transcript.advisor")
      : meta.customType === "custom"
        ? tr("transcript.notice")
        : meta.customType;
  const severityText =
    meta.severity === "blocker"
      ? tr("transcript.blocker")
      : meta.severity === "concern"
        ? tr("transcript.concern")
        : meta.severity === "nit"
          ? tr("transcript.nit")
          : undefined;
  const severityClass =
    meta.severity === "blocker"
      ? "text-red-400"
      : meta.severity === "concern"
        ? "text-amber-400"
        : "text-content/55";
  return { label, severityText, severityClass };
}

/** The advisory body under an interjection, wherever the note is surfaced. */
export const INTERJECTION_BODY =
  "min-w-0 whitespace-pre-wrap break-words font-sans text-[12.5px] leading-5 text-content/70";
