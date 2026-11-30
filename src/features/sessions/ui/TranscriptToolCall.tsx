import { useState } from "react";
import {
  ChevronRight,
  CircleDashed,
  CircleHelp,
  Minus,
  X,
} from "../../../shared/ui/icons";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import { formatInteger } from "../../../shared/lib/numbers";
import { useEditDiffCounts } from "../../settings/model/displayPrefs";
import { ToolDiffPreview } from "./ToolDiffPreview";
import { ShellCommandOutput } from "./ShellCommandOutput";
import { isExecuteTool } from "../../../integrations/harness/core/preview";
import { settledQuestionBody } from "./TranscriptQuestions";
import { useToolDetail } from "./useToolDetail";
import type { Block, ToolPreview } from "../model/session";
import type { ApprovalDecision } from "../../../integrations/harness";
import {
  kernelcodeToolCall,
  type KernelCodeToolCall,
} from "../model/kernelcodeToolCall";
import {
  isQuestionTool,
  needsApproval,
  resolveToolCallDisplay,
  toolActivityLabel,
  toolActivityPhase,
  toolCallLabel,
  toolCallState,
  type ToolCallState,
} from "../model/transcriptActivity";

const ACTION_LABEL_KEYS: Record<string, LocaleKey> = {
  Read: "transcript.verb.read",
  Write: "transcript.verb.write",
  Edit: "transcript.verb.edit",
  List: "transcript.verb.list",
  Find: "transcript.verb.find",
  Skill: "transcript.verb.skill",
};

/** A provider-supplied action may be a prototype key such as `__proto__`. */
function actionLabelKey(action: string | undefined): LocaleKey | undefined {
  if (action === undefined) return undefined;
  return Object.hasOwn(ACTION_LABEL_KEYS, action)
    ? ACTION_LABEL_KEYS[action]
    : undefined;
}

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

function ActivityToolIcon({
  state,
  live = false,
  question = false,
}: {
  state: ToolCallState;
  live?: boolean;
  question?: boolean;
}) {
  if (question) {
    return (
      <CircleHelp aria-hidden
        className={`size-3.5 shrink-0 ${state === "pending" ? "text-content/40" : "text-content/50"}`}
        strokeWidth={1.75}
      />
    );
  }
  if (state === "pending") {
    return (
      <CircleDashed aria-hidden
        className={`size-3.5 shrink-0 text-content/40 ${live ? "zen-tool-spin" : ""}`}
        strokeWidth={1.75}
      />
    );
  }

  return (
    <Minus aria-hidden className="size-3.5 shrink-0 text-content/50" strokeWidth={1.75} />
  );
}

/** Failure stays marked. Running and success do not get a trailing icon. */
function ToolCallStatusIcon({ state }: { state: ToolCallState }) {
  if (state === "rejected") {
    return <X aria-hidden className="size-3.5 shrink-0 text-red-400" strokeWidth={2} />;
  }
  return null;
}

export function ToolCallSummary({
  label,
  preview,
  cwd,
  onOpenFile,
  onOpenDiff,
  interactive = true,
  chip = false,
  failed = false,
  status = "accepted",
  actionLabel,
  commandTarget,
}: {
  label: string;
  /** Overrides the parsed verb; the target keeps coming from the label. */
  actionLabel?: string;
  /** A command target for a row whose label has no file verb (shell rows). */
  commandTarget?: string;
  preview?: ToolPreview;
  cwd?: string;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  interactive?: boolean;
  /** Sets the file off in a chip, for rows that lean on a rail for structure. */
  chip?: boolean;
  failed?: boolean;
  status?: ToolCallState;
}) {
  const { t } = useLocale();
  const display = resolveToolCallDisplay(label, preview, cwd);
  const { fileName, filePath, previewMatchesFile } = display;
  const action = actionLabel ?? display.action;
  const actionKey = actionLabelKey(action);
  const target = commandTarget ?? display.target;
  const isFile = commandTarget ? false : display.isFile;
  if (!action) {
    return (
      <span
        className={`min-w-0 flex-1 truncate font-mono text-[13px] ${
          failed ? "text-red-400" : chip ? "text-content/65" : "text-content/80"
        }`}
        title={label}
      >
        {label}
      </span>
    );
  }
  if (!target) {
    return (
      <span className="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[13px]">
        <span
          className={`min-w-0 truncate font-sans text-sm ${failed ? "text-red-400" : "text-content/50"}`}
        >
          {actionKey ? t(actionKey) : action}
        </span>
      </span>
    );
  }
  const openFile =
    display.action === "Edit" || display.action === "Write"
      ? (onOpenDiff ?? onOpenFile)
      : onOpenFile;
  const canOpen = interactive && !!openFile && !!filePath;
  const canPreview =
    interactive &&
    preview?.kind === "write" &&
    previewMatchesFile &&
    (preview.contentOnly ||
      preview.lines?.some((line) => line.kind !== "context"));
  const actionTone = failed ? "text-red-400" : "text-content/50";
  const targetTone = failed
    ? "text-red-400"
    : chip
      ? "text-content/70"
      : "text-content/85";

  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[13px]">
      <span className={`shrink-0 font-sans text-sm ${actionTone}`}>
        {actionKey ? t(actionKey) : action}
      </span>
      {isFile ? (
        canPreview ? (
          <ToolDiffPreview
            preview={preview}
            label={target}
            status={status}
            cwd={cwd}
            onOpen={openFile && filePath ? () => openFile(filePath) : undefined}
            onOpenFile={onOpenFile}
            className={`-my-0.5 flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left hover:text-sky-300 ${
              chip
                ? `max-w-full bg-content/6 hover:bg-content/10 ${targetTone}`
                : `flex-1 hover:bg-content/6 ${targetTone}`
            }`}
          >
            <FileTypeIcon name={fileName} isDir={false} />
            <span className="min-w-0 truncate">{target}</span>
            <EditLineCounts preview={previewMatchesFile ? preview : undefined} />
          </ToolDiffPreview>
        ) : canOpen ? (
          <button
            type="button"
            className={`-my-0.5 flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-left hover:text-sky-300 ${
              chip
                ? `max-w-full bg-content/6 hover:bg-content/10 ${targetTone}`
                : `flex-1 hover:underline ${targetTone}`
            }`}
            title={target}
            onClick={(event) => {
              event.stopPropagation();
              openFile?.(filePath);
            }}
          >
            <FileTypeIcon name={fileName} isDir={display.action === "List"} />
            <span className="min-w-0 truncate">{target}</span>
            <EditLineCounts preview={previewMatchesFile ? preview : undefined} />
          </button>
        ) : (
          <span
            className={`flex min-w-0 items-center gap-1 rounded px-1 ${
              chip
                ? `max-w-full bg-content/6 ${targetTone}`
                : `flex-1 ${targetTone}`
            }`}
            title={target}
          >
            <FileTypeIcon name={fileName} isDir={display.action === "List"} />
            <span className="min-w-0 truncate">{target}</span>
            <EditLineCounts preview={previewMatchesFile ? preview : undefined} />
          </span>
        )
      ) : (
        <span
          className={`flex min-w-0 flex-1 items-center gap-1.5 pl-1 ${targetTone}`}
          title={target}
        >
          <span className="min-w-0 truncate">{target}</span>
        </span>
      )}
    </span>
  );
}

/**
 * How much an edit moved, next to the file it moved. The hover card has shown
 * these counts all along; keeping them in the row is what makes a long run of
 * edits readable without opening each one.
 */
function EditLineCounts({ preview }: { preview?: ToolPreview }) {
  const show = useEditDiffCounts();
  if (!show || preview?.kind !== "write") return null;
  const added = preview.additions ?? 0;
  const removed = preview.deletions ?? 0;
  if (added === 0 && removed === 0) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 font-sans text-[10.5px] font-semibold tabular-nums">
      {added > 0 ? (
        <span className="text-diff-add-fg">+{formatInteger(added)}</span>
      ) : null}
      {removed > 0 ? (
        <span className="text-diff-del-fg">-{formatInteger(removed)}</span>
      ) : null}
    </span>
  );
}

export function ToolCallIcon({
  state,
  question = false,
}: {
  state: ToolCallState;
  question?: boolean;
}) {
  if (question) {
    return (
      <CircleHelp aria-hidden
        className={`size-3.5 shrink-0 ${state === "pending" ? "text-content/40" : "text-content/50"}`}
        strokeWidth={1.75}
      />
    );
  }
  if (state === "rejected") {
    return <X aria-hidden className="size-3.5 shrink-0 text-red-400" strokeWidth={2} />;
  }
  if (state === "pending") {
    return (
      <CircleDashed aria-hidden
        className="size-3.5 shrink-0 text-content/40"
        strokeWidth={1.75}
      />
    );
  }
  return null;
}

export function ApprovalControls({
  block,
  onApproval,
}: {
  block: Block;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
}) {
  const { t } = useLocale();
  const approval = block.approval;
  if (!approval || approval.decided || !onApproval) return null;
  const allowAlways = approval.allowAlways !== false;
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <button
        type="button"
        className="shrink-0 whitespace-nowrap rounded-md bg-content px-3 py-1 text-xs text-background-base hover:bg-content/80"
        onClick={() => onApproval(approval.requestId, "allow")}
      >
        {t("transcript.allow")}
      </button>
      {allowAlways ? (
        <button
          type="button"
          className="shrink-0 whitespace-nowrap rounded-md bg-content/10 px-3 py-1 text-xs text-content/70 hover:bg-content/20"
          onClick={() => onApproval(approval.requestId, "always")}
        >
          {t("transcript.allow_always")}
        </button>
      ) : null}
      <button
        type="button"
        className="shrink-0 whitespace-nowrap rounded-md bg-content/10 px-3 py-1 text-xs text-content/70 hover:bg-content/20"
        onClick={() => onApproval(approval.requestId, "deny")}
      >
        {t("transcript.deny")}
      </button>
    </div>
  );
}
