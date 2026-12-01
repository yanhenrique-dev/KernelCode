/**
 * Public entry point for the session model.
 *
 * The types live beside the behavior that depends on them: transcript blocks
 * and queued turns, turn/plan/handoff metadata, the session record itself, and
 * the pure helpers for titles, status and construction. This module only keeps
 * the historical import surface stable.
 */
export * from "./sessionTurnTypes";
export * from "./sessionBlockTypes";
export * from "./sessionModel";
export * from "./sessionFactory";
export * from "./sessionTitles";

export { HARNESSES, HARNESS_TITLE } from "./harness";
export type { HarnessId } from "./harness";
