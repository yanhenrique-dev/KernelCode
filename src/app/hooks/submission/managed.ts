import type { SubmitOptions } from "../../model/submission";
import { trNow } from "../../model/localeNow";
import { isPreparingHandoff } from "../../../features/sessions/model/handoff";
import type { Session } from "../../../features/sessions/model/session";
import type { UserTurnCards } from "./types";

export type ManagedTargetCheck =
  | { kind: "not-managed" }
  | { kind: "ok"; target: Session }
  | { kind: "unavailable" };

/**
 * A managed submit may only replace an idle turn on an existing session.
 * The snapshot comes from the caller so the gate and the commit read the
 * same list.
 */
export function validateManagedTarget(input: {
  requested: boolean;
  target: Session | undefined;
  removingSessionIds: ReadonlySet<string>;
}): ManagedTargetCheck {
  if (!input.requested) return { kind: "not-managed" };
  if (
    !input.target ||
    input.target.busy ||
    input.target.pendingSwitch ||
    isPreparingHandoff(input.target) ||
    input.removingSessionIds.has(input.target.id)
  ) {
    return { kind: "unavailable" };
  }
  return { kind: "ok", target: input.target };
}

/** Report the managed rejection exactly once, then refuse the submission. */
export function settleManagedFailure(
  options: SubmitOptions | undefined,
): false {
  options?.onSettled?.({
    status: "failed",
    text: "",
    error: trNow("app.gate.session.unavailable"),
  });
  return false;
}

/** A tracked app request must wait until the session is idle again. */
export function trackAppRequest(
  session: Session | undefined,
  options: SubmitOptions | undefined,
): boolean {
  return !!options?.appRequestId && !!session?.busy;
}

/** App-authored turns are hidden from the transcript. */
export function markInternalCards(
  cards: UserTurnCards,
  options: SubmitOptions | undefined,
): UserTurnCards {
  return {
    ...cards,
    ...(options?.managed || options?.monoSessionCompletion
      ? { internal: true }
      : {}),
    ...(options?.monoSessionCompletion
      ? { monoSessionCompletion: options.monoSessionCompletion }
      : {}),
  };
}
