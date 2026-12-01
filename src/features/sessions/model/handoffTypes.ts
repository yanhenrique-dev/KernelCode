import type { HarnessId, PendingHarnessSwitch } from "./session";

/** Composer chip: recap is injected on send so the user can add context first. */
export type HandoffComposerCard = {
  from: HarnessId;
  to: HarnessId;
  brief: string;
  request?: string;
  files?: number;
};

export type ComposerSwitchPlan =
  | { kind: "model" }
  | { kind: "empty"; forget: HarnessId }
  | {
      kind: "revert";
      restoreProviderSessionId?: string;
      restoreProviderAccountId?: string;
    }
  | { kind: "arm"; pending: PendingHarnessSwitch };
