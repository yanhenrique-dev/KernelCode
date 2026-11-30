import {
  bindOpenCodeSession,
  cancelOpenCodeTurn,
  compactOpenCodeContext,
  deleteOpenCodeProviderSession,
  forgetOpenCodeSession,
  reconcileOpenCodeSession,
  renameOpenCodeProviderSession,
  archiveOpenCodeProviderSession,
  listOpenCodeSavedPermissions,
  listOpenCodeConfig,
  listOpenCodePlugins,
  checkOpenCodePluginUpdates,
  updateOpenCodePlugins,
  deleteOpenCodeSavedPermission,
  respondOpenCodeApproval,
  respondOpenCodeQuestion,
  rewindOpenCodeLastTurn,
  hasOpenCodeBackgroundWork,
  parkOpenCodeSession,
  sendOpenCodeTurn,
  steerOpenCodeTurn,
  stopOpenCodeSession,
} from "./opencode";
import { openCodeCommandProvider } from "./opencodeCommands";
import { loadOpenCodeCatalog } from "./opencodeCatalog";
import {
  generateOpenCodeBranchName,
  generateOpenCodeCommitMessage,
  generateOpenCodePrContent,
} from "./opencodeGit";
import { generateOpenCodeSessionTitle } from "./opencodeTitle";
import {
  runOpenCodeTextPrompt,
  stopOpenCodeTextPrompt,
  warmupOpenCodeText,
} from "./opencodeText";
import {
  registerHarness,
  type HarnessAdapter,
} from "../../core/harnessAdapter";

export const openCodeAdapter: HarnessAdapter = {
  id: "opencode",
  live: true,
  commands: openCodeCommandProvider,
  rewindLastTurn: rewindOpenCodeLastTurn,
  sendTurn: sendOpenCodeTurn,
  compactContext: compactOpenCodeContext,
  steerTurn: steerOpenCodeTurn,
  cancelTurn: cancelOpenCodeTurn,
  respondApproval: respondOpenCodeApproval,
  respondQuestion: respondOpenCodeQuestion,
  stopSession: stopOpenCodeSession,
  parkSession: parkOpenCodeSession,
  hasBackgroundWork: hasOpenCodeBackgroundWork,
  forgetSession: forgetOpenCodeSession,
  deleteProviderSession: deleteOpenCodeProviderSession,
  renameProviderSession: renameOpenCodeProviderSession,
  archiveProviderSession: archiveOpenCodeProviderSession,
  listSavedPermissions: listOpenCodeSavedPermissions,
  listConfig: listOpenCodeConfig,
  listPlugins: listOpenCodePlugins,
  checkPluginUpdates: checkOpenCodePluginUpdates,
  updatePlugins: updateOpenCodePlugins,
  removeSavedPermission: deleteOpenCodeSavedPermission,
  reconcileSession: reconcileOpenCodeSession,
  bindSession: bindOpenCodeSession,
  loadCatalog: loadOpenCodeCatalog,
  generateTitle: generateOpenCodeSessionTitle,
  generateCommitMessage: generateOpenCodeCommitMessage,
  generatePrContent: generateOpenCodePrContent,
  generateBranchName: generateOpenCodeBranchName,
  warmupText: warmupOpenCodeText,
  runTextPrompt: runOpenCodeTextPrompt,
  stopTextPrompt: stopOpenCodeTextPrompt,
};

let registered = false;

export function ensureOpenCodeRegistered(): void {
  if (registered) return;
  registerHarness(openCodeAdapter);
  registered = true;
}
