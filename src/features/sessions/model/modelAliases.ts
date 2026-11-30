import type { AgentModel } from "./modelTypes";

/**
 * Welcome-scene checks all look at the same three user-visible aliases of a
 * model. Keeping the field list here means a new alias cannot be recognised by
 * one harness check and missed by another.
 */
export function matchesModelAlias(model: AgentModel, pattern: RegExp): boolean {
  return [model.id, model.nativeId, model.name].some(
    (value) => value != null && pattern.test(value),
  );
}
