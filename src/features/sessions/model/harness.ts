/**
 * The harnesses this build ships. This lives apart from `session.ts` so the
 * model layer and the per-project provider settings can share the list without
 * importing the session model back (which formed a runtime cycle).
 */
export type HarnessId = "opencode";

export const HARNESSES: HarnessId[] = ["opencode"];

export const HARNESS_TITLE: Record<HarnessId, string> = {
  opencode: "OpenCode",
};
