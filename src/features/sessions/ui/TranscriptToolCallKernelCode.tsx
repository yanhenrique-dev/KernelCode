import { useState } from "react";
import { ChevronRight } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import type { ApprovalDecision } from "../../../integrations/harness";
import type { KernelCodeToolCall } from "../model/kernelcodeToolCall";
import type { Block } from "../model/session";
import {
  needsApproval,
  toolCallState,
} from "../model/transcriptActivity";
import { useToolDetail } from "./useToolDetail";
import { ApprovalControls } from "./TranscriptToolCallApproval";
import { ToolCallStatusIcon } from "./TranscriptToolCallIcons";

export function KernelCodeMark({
  className = "size-4",
}: {
  className?: string;
}) {
  return <img
    src="/kernelcode.png"
    alt=""
    width={16}
    height={16}
    className={`shrink-0 ${className}`}
  />;
}

/** KernelCode commands read like the other activity rows; failures expose their output. */
export function KernelCodeCallRow({
  block,
  call,
  onApproval,
}: {
  block: Block;
  call: KernelCodeToolCall;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
}) {
  const { t } = useLocale();
  const state = toolCallState(block);
  const [errorOpen, setErrorOpen] = useState(false);
  const stored = useToolDetail(block, errorOpen);
  const output =
    stored.detail?.trim() ||
    (stored.pending ? t("transcript.output_loading") : undefined) ||
    block.tool?.preview?.output?.trim();
  const hasError = state === "rejected" && (!!output || stored.omitted);
  const pendingApproval = needsApproval(block);
  const command = `kernelcode app ${call.action}`;
  const verb = pendingApproval
    ? t("transcript.mc_run")
    : state === "pending"
      ? t("transcript.mc_running")
      : t("transcript.mc_ran");
  const summary = (
    <>
      <span
        className={`shrink-0 font-sans text-sm ${state === "rejected" ? "text-red-400" : "text-content/50"}`}
      >
        {verb}
      </span>
      <span
        className={`flex min-w-0 max-w-full items-center gap-1 rounded bg-content/6 px-1 font-mono text-[13px] ${state === "rejected" ? "text-red-400" : "text-content/70"}`}
        title={command}
      >
        <KernelCodeMark className="size-3.5" />
        <span className="min-w-0 truncate">{command}</span>
      </span>
      <ToolCallStatusIcon state={state} />
      {hasError ? (
        <ChevronRight aria-hidden
          className={`size-3.5 shrink-0 text-red-400/60 transition-transform ${errorOpen ? "rotate-90" : ""}`}
          strokeWidth={1.75}
        />
      ) : null}
    </>
  );
  return (
    <div data-kernelcode-tool-call={call.action} className="min-w-0">
      {hasError ? (
        <button
          type="button"
          aria-expanded={errorOpen}
          aria-label={
            errorOpen
              ? t("transcript.error_details.hide", {
                  label: `KernelCode: ${call.label}`,
                })
              : t("transcript.error_details.show", {
                  label: `KernelCode: ${call.label}`,
                })
          }
          onClick={() => setErrorOpen((value) => !value)}
          className="flex w-full min-w-0 items-center gap-1.5 py-1 text-left"
        >
          {summary}
        </button>
      ) : (
        <div className="flex min-w-0 items-center gap-1.5 py-1">{summary}</div>
      )}
      {errorOpen && hasError ? (
        <pre className="min-w-0 whitespace-pre-wrap break-words py-1 pl-5 font-mono text-[12px] leading-5 text-red-400/80">
          {output}
        </pre>
      ) : null}
      {pendingApproval ? (
        <pre className="max-h-32 min-w-0 overflow-auto whitespace-pre-wrap break-all py-1 pl-5 font-mono text-[12px] leading-5 text-content/70">
          {call.command}
        </pre>
      ) : null}
      <ApprovalControls block={block} onApproval={onApproval} />
    </div>
  );
}
