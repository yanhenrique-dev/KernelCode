import { matchesModelAlias } from "./modelAliases";
import type { AgentModel } from "./modelTypes";

const ASTRA_ALIAS = /(^|[^a-z0-9])astra([^a-z0-9]|$)/i;

export function isAstraModel(model: AgentModel): boolean {
  return matchesModelAlias(model, ASTRA_ALIAS);
}
