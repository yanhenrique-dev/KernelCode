import { ensureOpenCodeRegistered } from "../providers/opencode/opencodeAdapter";

/** Register all known live harness adapters. Idempotent. */
export function registerBuiltinHarnesses(): void {
  ensureOpenCodeRegistered();
}
