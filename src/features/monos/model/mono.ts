// Public surface stays on this facade; each implementation lives in the
// focused module that owns it. Re-exports keep every caller unchanged.
export type {
  Mono,
  MonoLook,
  MonoProject,
  MonoState,
  MonoStatus,
} from "./monoTypes";
export { MONO_STATUS_KEYS } from "./monoTypes";
export { MONO_COLORS, createMono, nextMonoLook } from "./monoIdentity";
export {
  defaultMonoName,
  monoLook,
  monoProjectsPhrase,
  monoState,
} from "./monoDisplay";
export {
  HANDED_KEY,
  listMonos,
  loadOpenMono,
  migrateLegacyMonoStorage,
  monosSnapshot,
  saveOpenMono,
  subscribeMonos,
} from "./monoStorage";
export {
  findMono,
  isMonoSession,
  monoForSession,
  monoWorksOn,
  saveMonoSessionId,
} from "./monoMembership";
export {
  addMonoProject,
  rebaseMonoProjects,
  removeMono,
  removeMonoProject,
  reorderMonos,
  saveMonoMascot,
  saveMonoName,
  updateMono,
} from "./monoMutations";
