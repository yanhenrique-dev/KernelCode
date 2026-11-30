export {
  ActivityPhases,
  sameActivity,
  type ActivityPhasesProps,
} from "./activity/ActivityPhases";
export { SubagentStack } from "./activity/SubagentStack";
export { ActivityRow } from "./activity/ActivityRows";
export { MonoActivityTrail } from "./activity/MonoActivityTrail";
export {
  ActivityPhaseIcon,
  interjectionChrome,
  INTERJECTION_BODY,
} from "./activity/activityFacts";
export { useTurnScrollAnchor } from "./transcript/useTurnScrollAnchor";
export { useElapsedFrom } from "./transcript/useElapsedFrom";

// Compatibility bridge: new consumers import the pure helpers directly from
// ActivityPhaseParts; this re-export stays for callers outside this directory.
export { followsAfterScroll, scrollClampedToBottom } from "./ActivityPhaseParts";
