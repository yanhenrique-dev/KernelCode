/** Bridge calls used by the branch picker behind one UI-layer import. */
export {
  gitCheckout,
  gitCommit,
  gitCreateBranch,
  gitStageAll,
  gitStash,
  isCheckoutBlockedByChanges,
  notifyGitChanged,
} from "../../../platform/tauri/fs";
