import type { QueueAdmission, QueueSubmission } from "./queueContracts";
import { admitBusySubmission } from "./queueBusy";
import {
  admitMonoPendingMessage,
  steerMonoQueuedHead,
} from "./queueMono";

export type { QueueAdmission, QueueSubmission } from "./queueContracts";
export { admitBusySubmission, admitMonoPendingMessage, steerMonoQueuedHead };

/** Run the three local admissions in their original precedence order. */
export function admitQueuedSubmission(
  input: QueueSubmission,
): QueueAdmission {
  const monoPending = admitMonoPendingMessage(input);
  if (monoPending.matched) return monoPending;
  const monoSteer = steerMonoQueuedHead(input);
  if (monoSteer.matched) return monoSteer;
  return admitBusySubmission(input);
}
