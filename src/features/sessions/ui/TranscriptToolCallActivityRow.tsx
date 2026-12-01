import { useState } from "react";
import { ChevronRight } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import type { ApprovalDecision } from "../../../integrations/harness";
import { kernelcodeToolCall } from "../model/kernelcodeToolCall";
import type { Block } from "../model/session";
import {
  isQuestionTool,
  needsApproval,
  resolveToolCallDisplay,
  toolActivityLabel,
  toolActivityPhase,
  toolCallLabel,
  toolCallState,
} from "../model/transcriptActivity";
import { isExecuteTool } from "../../../integrations/harness/core/preview";
import { settledQuestionBody } from "./TranscriptQuestions";
import { ShellCommandOutput } from "./ShellCommandOutput";
import { useToolDetail } from "./useToolDetail";
import { ApprovalControls } from "./TranscriptToolCallApproval";
import {
  ActivityToolIcon,
  ToolCallStatusIcon,
} from "./TranscriptToolCallIcons";
import { KernelCodeCallRow } from "./TranscriptToolCallKernelCode";
import { ToolCallSummary } from "./TranscriptToolCallSummary";

export function ActivityToolRow({
  block,
  cwd,
  live = false,
  bare = false,
  onApproval,
  onOpenFile,
  onOpenDiff,
}: {
  block: Block;
  cwd?: string;
  live?: boolean;
  bare?: boolean;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  const { t } = useLocale();
  const [errorOpen, setErrorOpen] = useState(false);
  const [shellOpen, setShellOpen] = useState(false);
  const output = useToolDetail(block, errorOpen);
  // Stack the answer capsules under the row: the compact trail gives the
  // summary all the width, and an inline body used to collapse to nothing.
  const questionBody = settledQuestionBody(block);
  const appCall = kernelcodeToolCall(block, t);
  const shell = isExecuteTool(block.tool?.kind, block.text || block.tool?.title);
  if (appCall) {
    return (
      <KernelCodeCallRow block={block} call={appCall} onApproval={onApproval} />
    );
  }
  const label = toolCallLabel(block, cwd, t);
  const state = toolCallState(block);
  const question = isQuestionTool(block);
  const pending = needsApproval(block);
  // The row speaks in the call's own tense: a pending write says "Preparing to
  // edit file", a running one "Editing file", never the provider's raw name.
  const parsed = resolveToolCallDisplay(label, block.tool?.preview, cwd);
  const fileVerb =
    parsed.action === "Read" ||
    parsed.action === "Find" ||
    parsed.action === "List" ||
    parsed.action === "Skill";
  const activityLabel = fileVerb
    ? null
    : toolActivityLabel(block, toolActivityPhase(block), t);
  const commandTarget =
    activityLabel && shell && !parsed.action ? label : undefined;
  const accessibleLabel = activityLabel ?? label;
  const errorDetail =
    !pending && state === "rejected"
      ? output.omitted
        ? (output.detail?.trim() ?? t("transcript.output_loading"))
        : output.detail?.trim()
      : undefined;
  const summary = (
    <ToolCallSummary
      label={label}
      actionLabel={activityLabel ?? undefined}
      commandTarget={commandTarget}
      preview={block.tool?.preview}
      cwd={cwd}
      chip={bare}
      failed={state === "rejected"}
      status={state}
      onOpenFile={onOpenFile}
      onOpenDiff={onOpenDiff}
    />
  );

  return (
    <div className="flex min-w-0 flex-col">
      {errorDetail ? (
        <div
          aria-label={t("transcript.failed_call_label", { label: accessibleLabel })}
          className="group flex min-w-0 items-center gap-1.5 py-1"
        >
          {bare && !question ? null : (
            <ActivityToolIcon
              state={state}
              live={live}
              question={question}
            />
          )}
          <div
            className="flex min-w-0 flex-1 cursor-pointer"
            onClick={() => setErrorOpen((value) => !value)}
          >
            {summary}
          </div>
          <ToolCallStatusIcon state={state} />
          <button
            type="button"
            aria-expanded={errorOpen}
            aria-label={
              errorOpen
                ? t("transcript.error_details.hide", { label })
                : t("transcript.error_details.show", { label })
            }
            onClick={() => setErrorOpen((value) => !value)}
            className="-m-1 shrink-0 rounded p-1"
          >
            <ChevronRight aria-hidden
              className={`size-3.5 text-red-400/60 transition-transform ${errorOpen ? "rotate-90" : ""}`}
              strokeWidth={1.75}
            />
          </button>
        </div>
      ) : (
        <div
          aria-label={t("transcript.tool_call_label", { label: accessibleLabel })}
          className={`flex min-w-0 items-center gap-1.5 py-1 ${shell ? "cursor-pointer" : ""}`}
          onClick={shell ? () => setShellOpen((value) => !value) : undefined}
        >
          {bare && !question ? null : (
            <ActivityToolIcon
              state={state}
              live={live}
              question={question}
            />
          )}
          {summary}
          {shell ? (
            <ChevronRight
              className={`size-3.5 shrink-0 text-content/30 transition-transform ${shellOpen ? "rotate-90" : ""}`}
              strokeWidth={1.75}
            />
          ) : null}
          {pending ? null : <ToolCallStatusIcon state={state} />}
        </div>
      )}
      {questionBody}
      {pending ? (
        <ApprovalControls block={block} onApproval={onApproval} />
      ) : null}
      {shell && shellOpen ? <ShellCommandOutput block={block} open /> : null}
      {errorOpen && errorDetail ? (
        <pre
          className={`min-w-0 whitespace-pre-wrap break-words py-1 font-mono text-[12px] leading-5 text-red-400/80 ${bare ? "" : "pl-5"}`}
        >
          {errorDetail}
        </pre>
      ) : null}
    </div>
  );
}
