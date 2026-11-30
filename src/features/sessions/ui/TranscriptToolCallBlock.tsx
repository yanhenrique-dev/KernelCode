import { memo, useState } from "react";

import { ChevronRight } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import type { ApprovalDecision } from "../../../integrations/harness";
import {
  isEditTool,
  isReadTool,
  isSearchTool,
  stubFilePreview,
} from "../../../integrations/harness/core/preview";
import { FilePreview } from "../../files/ui/FilePreview";
import { kernelcodeToolCall } from "../model/kernelcodeToolCall";
import type { Block } from "../model/session";
import {
  isIncompleteTool,
  isQuestionTool,
  needsApproval,
  toolCallLabel,
  toolCallState,
} from "../model/transcriptActivity";
import { settledQuestionBody } from "./TranscriptQuestions";
import {
  ApprovalControls,
  KernelCodeCallRow,
  ToolCallIcon,
  ToolCallSummary,
} from "./TranscriptToolCall";
import { useToolDetail } from "./useToolDetail";
import {
  sameActivity,
  type ActivityPhasesProps,
} from "./TranscriptActivity";

type MonoWorkApprovalsProps = Pick<
  ActivityPhasesProps,
  "blocks" | "cwd" | "onApproval" | "onOpenFile" | "onOpenDiff"
>;

/** Pending approvals stay actionable while the rest of the work is hidden. */
export const MonoWorkApprovals = memo(function MonoWorkApprovals({
  blocks,
  cwd,
  onApproval,
  onOpenFile,
  onOpenDiff,
}: MonoWorkApprovalsProps) {
  return (
    <div className="flex min-w-0 flex-col px-4">
      {blocks.filter(needsApproval).map((block) => (
        <ToolCall
          key={block.id}
          block={block}
          cwd={cwd}
          embedded
          onApproval={onApproval}
          onOpenFile={onOpenFile}
          onOpenDiff={onOpenDiff}
        />
      ))}
    </div>
  );
}, sameActivity);

export function ToolCall({
  block,
  cwd,
  onApproval,
  onOpenFile,
  onOpenDiff,
  embedded,
}: {
  block: Block;
  cwd?: string;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  embedded?: boolean;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const output = useToolDetail(block, open);
  const preview = block.tool?.preview;
  const label = toolCallLabel(block, cwd, t);
  const question = isQuestionTool(block);
  const detail = output.detail?.trim();
  const expanded = output.pending
    ? t("transcript.output_loading")
    : detail && detail !== label
      ? detail
      : label;
  const state = toolCallState(block);
  const stateLabel =
    state === "accepted"
      ? t("transcript.accepted")
      : state === "rejected"
        ? t("transcript.rejected")
        : t("picker.tasks.pending");
  const editTool = isEditTool(
    block.tool?.kind,
    block.text || block.tool?.title,
    preview,
  );
  const compact =
    isReadTool(block.tool?.kind, label, preview) ||
    isSearchTool(block.tool?.kind, label, preview);
  const expandable =
    !compact && (output.omitted || (!!detail && detail !== label));

  const frame = embedded ? "py-0.5" : "px-4 py-1";

  const appCall = kernelcodeToolCall(block, t);
  if (appCall) {
    return (
      <div className={frame} data-block-id={block.id}>
        <KernelCodeCallRow block={block} call={appCall} onApproval={onApproval} />
      </div>
    );
  }

  if (editTool) {
    return (
      <div className={frame} data-block-id={block.id}>
        {needsApproval(block) ? (
          <FilePreview
            preview={preview ?? stubFilePreview(block.tool?.kind, label)}
            status={state}
            cwd={cwd}
            onOpenFile={onOpenDiff ?? onOpenFile}
          />
        ) : (
          <div className="flex min-w-0 items-center gap-2 py-1">
            <ToolCallIcon state={state} question={question} />
            <ToolCallSummary
              label={label}
              preview={preview}
              cwd={cwd}
              failed={state === "rejected"}
              status={state}
              onOpenFile={onOpenFile}
              onOpenDiff={onOpenDiff}
            />
          </div>
        )}
        <ApprovalControls block={block} onApproval={onApproval} />
      </div>
    );
  }

  if (isIncompleteTool(block, label, state)) return null;

  const questionBody = settledQuestionBody(block);

  return (
    <div className={frame} data-block-id={block.id}>
      <div className="flex w-full min-w-0 items-center gap-2">
        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={t("transcript.tool_call_state", {
              state: stateLabel,
              label,
            })}
            onClick={() => setOpen((value) => !value)}
            className="flex min-w-0 items-center gap-2 rounded-lg py-1.5 text-left"
          >
            <ToolCallIcon state={state} question={question} />
            <ToolCallSummary
              label={label}
              preview={preview}
              cwd={cwd}
              failed={state === "rejected"}
              onOpenFile={onOpenFile}
            />
            <ChevronRight aria-hidden
              className={`size-3.5 shrink-0 text-content/35 transition-transform ${open ? "rotate-90" : ""}`}
              strokeWidth={1.75}
            />
          </button>
        ) : (
          <div
            aria-label={t("transcript.tool_call_state", {
              state: stateLabel,
              label,
            })}
            className="flex min-w-0 items-center gap-2"
          >
            <ToolCallIcon state={state} question={question} />
            <ToolCallSummary
              label={label}
              preview={preview}
              cwd={cwd}
              failed={state === "rejected"}
              onOpenFile={onOpenFile}
            />
          </div>
        )}
      </div>
      {questionBody}
      {open && expandable ? (
        <pre className="mt-1.5 min-w-0 whitespace-pre-wrap break-words px-2.5 font-mono text-[12px] leading-5 text-content/55">
          {expanded}
        </pre>
      ) : null}
      <ApprovalControls block={block} onApproval={onApproval} />
    </div>
  );
}

