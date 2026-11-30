import type { ProviderConfigEntry } from "../../core/types";

/**
 * Workspace policy statements, as OpenCode normalizes them from
 * `opencode.json` (`policies` array). Shown read-only: editing policy is a
 * security decision, not a UI affordance.
 */

export type PolicyEffect = "allow" | "deny";

export type PolicyStatement = {
  /** The action the provider names, kept verbatim so a newer action stays visible. */
  action: string;
  resource: string;
  effect: PolicyEffect;
};

export type PolicyDocument = {
  /** Path of the config document this came from, in precedence order. */
  path: string;
  statements: PolicyStatement[];
};

/**
 * A policy action is a dotted or underscored identifier. Accepting any
 * well-formed action keeps an unknown statement visible instead of letting a
 * newer OpenCode release hide a deny rule from this page.
 */
const POLICY_ACTION_RE = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;

/**
 * Extract the policy statements from the config the server reads. Only the
 * `policies` array is looked at; document info may carry secrets and is
 * never copied elsewhere.
 */
export function policyDocumentsFromConfigEntries(
  entries: ProviderConfigEntry[],
): PolicyDocument[] {
  const documents: PolicyDocument[] = [];
  for (const entry of entries) {
    if (entry.type !== "document") continue;
    const raw = entry.info?.policies;
    if (!Array.isArray(raw)) continue;
    const statements: PolicyStatement[] = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const action =
        typeof rec.action === "string" ? rec.action.trim() : "";
      const resource =
        typeof rec.resource === "string" ? rec.resource.trim() : "";
      const effect = rec.effect;
      if (!action || action.length > 64 || !POLICY_ACTION_RE.test(action)) {
        continue;
      }
      if (!resource) continue;
      if (effect !== "allow" && effect !== "deny") continue;
      statements.push({ action, resource, effect });
    }
    if (statements.length > 0) documents.push({ path: entry.path, statements });
  }
  return documents;
}
