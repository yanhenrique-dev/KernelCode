import { resolveModel } from "../model/models";
import {
  hasPendingApproval,
  type Block,
  type HarnessId,
} from "../model/session";

export type TranscriptStatus = {
  currentModelName?: string;
  waitingForApproval: boolean;
  preparingHandoff: boolean;
};

/** What the transcript and its turns need to know about the live turn. */
export function transcriptStatus({
  blocks,
  pendingQuestion,
  harness,
  model,
}: {
  blocks: Block[];
  pendingQuestion: boolean;
  harness?: HarnessId;
  model?: string;
}): TranscriptStatus {
  const currentModelName = harness
    ? resolveModel(harness, model).name
    : undefined;
  const waitingForApproval = hasPendingApproval(blocks) || pendingQuestion;
  const preparingHandoff = blocks.some(
    (block) =>
      block.role === "handoff" && block.handoff?.status === "preparing",
  );
  return { currentModelName, waitingForApproval, preparingHandoff };
}

/** Completion announcement for readers when the log itself cannot carry it. */
export function AgentTranscriptAnnouncement({
  announcement,
}: {
  announcement: string;
}) {
  return (
    <span className="sr-only" aria-live="polite" aria-atomic="true">
      {announcement}
    </span>
  );
}
