/**
 * Lifecycle facade. The implementation lives in cohesive siblings so each
 * concern stays reviewable:
 *
 * - `appLifecycleBoot` restores the resumed workspace before first paint.
 * - `appLifecyclePersistence` writes sessions, snapshots and in-flight refs.
 * - `appLifecycleRuntime` owns quit state, live getters and window teardown.
 * - `appLifecycleQuit` coordinates dialogs and the multi-window quit handshake.
 *
 * Everything importers used to get from this module is re-exported here.
 */
export { hasInFlightSessions } from "../../features/sessions/model/inFlight";

export type {
  BootWorkspace,
  ResumedWorkspace,
} from "./appLifecycleBoot";
export {
  bindResumedSessions,
  loadBootWorkspace,
  loadResumedWorkspace,
} from "./appLifecycleBoot";

export { persistQuitState } from "./appLifecyclePersistence";

export {
  abortQuit,
  closeCurrentWindow,
  confirmReload,
  hideCurrentWindow,
  isAppQuitting,
  reapWindowRuntime,
  setQuitWorkspace,
} from "./appLifecycleRuntime";

export {
  askQuitConfirmation,
  closeBusyWindow,
  commitQuit,
  handleQuitRequested,
  reportQuitPoll,
} from "./appLifecycleQuit";
