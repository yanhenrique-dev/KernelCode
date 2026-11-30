import type { ReactNode } from "react";
import type {
  HarnessId,
  MessageQueueStatus,
  QueuedMessage,
  UsageLimit,
} from "../model/session";
import { MessageQueue } from "./MessageQueue";
import { ModelRepairNotice } from "./ModelRepairNotice";
import { UsageLimitNotice } from "./UsageLimitNotice";

type Props = {
  children?: ReactNode;
  harness: HarnessId;
  model: string;
  onUseModel: (harness: HarnessId, model: string) => void;
  usageLimit?: UsageLimit;
  onResume?: () => void;
  onResumeAtReset?: (enabled: boolean) => void;
  onDismiss?: () => void;
  messages: QueuedMessage[];
  status?: MessageQueueStatus;
  onDelete?: (messageId: string) => void;
  onEdit?: (messageId: string, text: string) => void;
  onEditingChange?: (messageId?: string) => void;
  onSteer?: (messageId: string) => void;
  onQueueResume?: () => void;
};

/** Notices and queued messages that sit between the question and the box. */
export function ComposerNotices({
  children,
  harness,
  model,
  onUseModel,
  usageLimit,
  onResume,
  onResumeAtReset,
  onDismiss,
  messages,
  status,
  onDelete,
  onEdit,
  onEditingChange,
  onSteer,
  onQueueResume,
}: Props) {
  return (
    <>
      {children}
      <ModelRepairNotice
        harness={harness}
        model={model}
        onUseModel={onUseModel}
      />
      {usageLimit ? (
        <UsageLimitNotice
          limit={usageLimit}
          onResume={onResume}
          onResumeAtReset={onResumeAtReset}
          onDismiss={onDismiss}
        />
      ) : null}
      <MessageQueue
        messages={messages}
        status={status}
        onDelete={onDelete}
        onEdit={onEdit}
        onEditingChange={onEditingChange}
        onSteer={onSteer}
        onResume={onQueueResume}
      />
    </>
  );
}
