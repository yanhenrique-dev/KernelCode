import { memo } from "react";

import type { ApprovalDecision } from "../../../integrations/harness";
import type { MessageDelivery } from "../../monos/model/monoMessaging";
import type { TranscriptLayout } from "../../settings/model/appearance";
import type {
  Block,
  HarnessId,
  PlanBuildTarget,
} from "../model/session";
import { PLAN_ADJUST_EVENT } from "../model/plan";
import {
  legacyTaskListFromText,
  TASK_CONTINUE_EVENT,
  TASK_DISMISS_EVENT,
} from "../model/taskList";
import { streamMeasurement } from "../model/streamingPerformance";
import { AgentMarkdown } from "./AgentMarkdown";
import { GeneratedImage } from "./GeneratedImage";
import { PlanPreview } from "./PlanPreview";
import { TaskListPreview } from "./TaskListPreview";
import { HandoffDivider, InterjectionDivider } from "./TranscriptDividers";
import { ToolCall } from "./TranscriptToolCallBlock";
import { UserMessageBlock } from "./UserMessageBlock";

export const TranscriptBlock = memo(function TranscriptBlock({
  block,
  layout,
  bubbleTail = false,
  compactFollowUp = false,
  stackedOnPrevious = false,
  delivery,
  onRetryMessage,
  visible,
  revealOnMount,
  stickyIndex,
  underLine = false,
  embedded = false,
  cwd,
  localMedia = false,
  onApproval,
  onSaveNote,
  onSendDraft,
  onRemoveDraft,
  onOpenFile,
  onOpenDiff,
  onOpenPlan,
  onBuildPlan,
  latestPlanId,
  latestTaskBlockId,
  planBusy,
  sessionBusy = false,
  planHarness,
  planModel,
  planModelSettings,
  onEditLastTurn,
  editing = false,
}: {
  block: Block;
  layout: TranscriptLayout;
  bubbleTail?: boolean;
  compactFollowUp?: boolean;
  /** True when this message stacks onto the one above it. */
  stackedOnPrevious?: boolean;
  delivery?: MessageDelivery;
  onRetryMessage?: (blockId: string) => void;
  visible?: boolean;
  revealOnMount?: boolean;
  stickyIndex: number;
  /** True when something already sits directly above this in the turn. */
  underLine?: boolean;
  /** True when the parent surface already provides the horizontal gutter. */
  embedded?: boolean;
  cwd?: string;
  /** Show local images and videos a reply links to, as Mono chats do. */
  localMedia?: boolean;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onSaveNote?: (text: string) => void | Promise<void>;
  onSendDraft?: (block: Block) => boolean | void;
  onRemoveDraft?: (block: Block) => boolean | void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
  onOpenPlan?: (blockId: string) => void;
  onBuildPlan?: (blockId: string, target?: PlanBuildTarget) => void;
  /** The plan card that still owns Build; older revisions are muted. */
  latestPlanId?: string;
  /** The newest task list; when the turn is idle it reports what is left. */
  latestTaskBlockId?: string;
  planBusy?: boolean;
  /** The session itself is running, even when this view is paged back. */
  sessionBusy?: boolean;
  planHarness?: HarnessId;
  planModel?: string;
  planModelSettings?: Record<string, string>;
  onEditLastTurn?: () => void;
  editing?: boolean;
}) {
  if (block.role === "user") {
    return (
      <UserMessageBlock
        block={block}
        layout={layout}
        bubbleTail={bubbleTail}
        compactFollowUp={compactFollowUp}
        stackedOnPrevious={stackedOnPrevious}
        delivery={delivery}
        onRetryMessage={onRetryMessage}
        visible={visible ?? true}
        stickyIndex={stickyIndex}
        cwd={cwd}
        onEdit={onEditLastTurn}
        editing={editing}
        onSaveNote={onSaveNote}
        onSendDraft={onSendDraft}
        onRemoveDraft={onRemoveDraft}
      />
    );
  }

  if (block.role === "image") {
    return block.image ? <GeneratedImage image={block.image} /> : null;
  }

  if (block.role === "tool") {
    return (
      <ToolCall
        block={block}
        cwd={cwd}
        embedded={embedded}
        onApproval={onApproval}
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
      />
    );
  }

  if (block.role === "reasoning") {
    return null;
  }

  if (block.role === "tasks") {
    if (!block.taskList?.items.length) return null;
    // A list settles with the turn that wrote it, not with the session: a
    // later running turn must not hide the "turn ended" state of this card.
    const settled =
      latestTaskBlockId === block.id &&
      (block.taskList.settled === true || !planBusy);
    return (
      <div
        data-task-list-block={block.id}
        className={embedded ? "py-1" : "px-4 py-1"}
      >
        <TaskListPreview
          items={block.taskList.items}
          explanation={block.taskList.explanation}
          interrupted={settled}
          canContinue={!sessionBusy && !planBusy}
          onContinue={() =>
            window.dispatchEvent(
              new CustomEvent(TASK_CONTINUE_EVENT, {
                detail: { blockId: block.id },
              }),
            )
          }
          onDismiss={() =>
            window.dispatchEvent(
              new CustomEvent(TASK_DISMISS_EVENT, {
                detail: { blockId: block.id },
              }),
            )
          }
        />
      </div>
    );
  }

  if (block.role === "plan") {
    if (block.orchestration) return null;
    const legacyTasks = legacyTaskListFromText(block.text);
    if (legacyTasks) {
      return (
        <div
          data-task-list-block={block.id}
          className={embedded ? "py-1" : "px-4 py-1"}
        >
          <TaskListPreview items={legacyTasks} />
        </div>
      );
    }
    return (
      <div className={embedded ? "py-1" : "px-4 py-1"}>
        <PlanPreview
          text={block.text}
          streaming={block.streaming}
          busy={planBusy}
          superseded={!!latestPlanId && latestPlanId !== block.id}
          onAdjust={() =>
            window.dispatchEvent(
              new CustomEvent(PLAN_ADJUST_EVENT, {
                detail: { blockId: block.id },
              }),
            )
          }
          plan={block.plan}
          harness={planHarness}
          model={planModel}
          modelSettings={planModelSettings}
          onOpen={onOpenPlan ? () => onOpenPlan(block.id) : undefined}
          onBuild={
            onBuildPlan ? (target) => onBuildPlan(block.id, target) : undefined
          }
        />
      </div>
    );
  }

  if (block.role === "approval") {
    return (
      <ToolCall
        block={block}
        cwd={cwd}
        embedded={embedded}
        onApproval={onApproval}
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
      />
    );
  }

  if (block.role === "handoff") {
    return <HandoffDivider block={block} />;
  }

  if (block.role === "system") {
    if (block.interjection) {
      return <InterjectionDivider block={block} />;
    }
    // The interruption stays in the data for resume, but its text is shown
    // beside the turn duration instead of in a separate row here.
    if (block.notice === "interrupt") return null;
    return (
      <div className={`${embedded ? "" : "px-4"} py-2 text-content/50`}>
        <pre className="min-w-0 whitespace-pre-wrap break-words">
          {block.text}
        </pre>
      </div>
    );
  }

  if (!block.text && block.streaming) return null;

  return (
    <div
      data-selectable-agent-response={block.streaming ? undefined : block.id}
      data-chat-message={block.id}
      data-chat-message-role="assistant"
      className={`min-w-0 pb-1 text-content ${embedded ? "" : "px-4"} ${underLine ? "pt-1" : "pt-3"}`}
    >
      <AgentMarkdown
        text={block.text}
        measurement={streamMeasurement(block)}
        streaming={block.streaming}
        revealOnMount={revealOnMount}
        cwd={cwd}
        onOpenFile={onOpenFile}
        localMedia={localMedia}
      />
    </div>
  );
});
