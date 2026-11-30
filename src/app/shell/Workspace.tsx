import { useRef } from "react";

import { registerBuiltinHarnesses } from "../../integrations/harness";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { InstalledUpdate } from "../../shared/lib/updateNotice";
import type { ResumedWorkspace } from "../data/appLifecycle";
import type { WindowTransferPayload } from "../model/windowTransfer";
import { useWorkspaceAutomation } from "./useWorkspaceAutomation";
import { useWorkspaceAutomationRecovery } from "./useWorkspaceAutomationRecovery";
import { useWorkspaceBootstrap } from "./useWorkspaceBootstrap";
import { useWorkspaceBtw } from "./useWorkspaceBtw";
import { useWorkspaceBtwCommands } from "./useWorkspaceBtwCommands";
import { useWorkspaceChromeState } from "./useWorkspaceChromeState";
import { useWorkspaceContext } from "./useWorkspaceContext";
import { useWorkspaceFileActions } from "./useWorkspaceFileActions";
import { useWorkspaceHarness } from "./useWorkspaceHarness";
import { useWorkspaceInboxPlans } from "./useWorkspaceInboxPlans";
import { useWorkspaceMonoChrome } from "./useWorkspaceMonoChrome";
import { useWorkspaceMonoSubmit } from "./useWorkspaceMonoSubmit";
import { useWorkspaceMonoViews } from "./useWorkspaceMonoViews";
import { useWorkspaceOrchestration } from "./useWorkspaceOrchestration";
import { useWorkspacePaneActions } from "./useWorkspacePaneActions";
import { useWorkspacePaneProps } from "./useWorkspacePaneProps";
import { useWorkspacePersistence } from "./useWorkspacePersistence";
import { useWorkspaceProjectActions } from "./useWorkspaceProjectActions";
import { useWorkspaceSessionLoad } from "./useWorkspaceSessionLoad";
import { useWorkspaceSessionSurfaces } from "./useWorkspaceSessionSurfaces";
import { useWorkspaceSidebar } from "./useWorkspaceSidebar";
import { useWorkspaceSidebarActions } from "./useWorkspaceSidebarActions";
import { useWorkspaceSidebarCommands } from "./useWorkspaceSidebarCommands";
import { useWorkspaceSidebarData } from "./useWorkspaceSidebarData";
import { useWorkspaceSidebarNavigation } from "./useWorkspaceSidebarNavigation";
import { useWorkspaceSurfaces } from "./useWorkspaceSurfaces";
import { useWorkspaceTabNavigation } from "./useWorkspaceTabNavigation";
import { useWorkspaceTabSurfaces } from "./useWorkspaceTabSurfaces";
import { useWorkspaceTitleBar } from "./useWorkspaceTitleBar";
import { useWorkspaceUsage } from "./useWorkspaceUsage";
import { useWorkspaceWorkers } from "./useWorkspaceWorkers";
import {
  useWorkspaceFoundation,
  type WorkspaceLateBindings,
} from "./WorkspaceFoundation";
import { WorkspaceShell } from "./WorkspaceShell";

// Register capabilities before composer hooks choose their discovery strategy.
registerBuiltinHarnesses();

export type AppProps = {
  windowTransfer?: WindowTransferPayload | null;
  resumed?: ResumedWorkspace | null;
  installedUpdate?: InstalledUpdate | null;
  history?: SessionSummary[];
  historyCwd?: string | null;
};

/**
 * Composition root for the workspace. Each hook owns one contiguous slice of
 * the former monolithic body and receives the accumulated state, so shared
 * state keeps a single owner and the hooks run in the original order.
 */
export function Workspace(props: AppProps) {
  const late = useRef<WorkspaceLateBindings>({
    activateTab: () => undefined,
    createWorkspaceTab: () => "",
    onWorktreeChange: async () => undefined,
  });
  const bootstrap = useWorkspaceBootstrap(props);
  const chromeState = useWorkspaceChromeState(bootstrap);
  const surfaces = useWorkspaceSurfaces(chromeState);
  const foundation = useWorkspaceFoundation(surfaces, late);
  const harness = useWorkspaceHarness(foundation);
  const context = useWorkspaceContext(harness);
  const usage = useWorkspaceUsage(context);
  const persistence = useWorkspacePersistence(usage);
  const tabNavigation = useWorkspaceTabNavigation(persistence, late);
  const tabSurfaces = useWorkspaceTabSurfaces(tabNavigation);
  const paneActions = useWorkspacePaneActions(tabSurfaces);
  const sessionLoad = useWorkspaceSessionLoad(paneActions);
  const sessionSurfaces = useWorkspaceSessionSurfaces(sessionLoad);
  const projectActions = useWorkspaceProjectActions(sessionSurfaces, late);
  const fileActions = useWorkspaceFileActions(projectActions);
  const monoSubmit = useWorkspaceMonoSubmit(fileActions);
  const automation = useWorkspaceAutomation(monoSubmit);
  const automationRecovery = useWorkspaceAutomationRecovery(automation);
  const inboxPlans = useWorkspaceInboxPlans(automationRecovery);
  const btw = useWorkspaceBtw(inboxPlans);
  const btwCommands = useWorkspaceBtwCommands(btw);
  const orchestration = useWorkspaceOrchestration(btwCommands);
  const workers = useWorkspaceWorkers(orchestration);
  const sidebarData = useWorkspaceSidebarData(workers);
  const sidebarNavigation = useWorkspaceSidebarNavigation(sidebarData);
  const sidebarActions = useWorkspaceSidebarActions(sidebarNavigation);
  const sidebarCommands = useWorkspaceSidebarCommands(sidebarActions);
  const paneProps = useWorkspacePaneProps(sidebarCommands);
  const monoViews = useWorkspaceMonoViews(paneProps);
  const monoChrome = useWorkspaceMonoChrome(monoViews);
  const titleBar = useWorkspaceTitleBar(monoChrome);
  const sidebar = useWorkspaceSidebar(titleBar);

  return <WorkspaceShell state={sidebar} />;
}
