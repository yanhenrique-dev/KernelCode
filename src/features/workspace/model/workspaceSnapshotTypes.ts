import type { InboxAskContext } from "../../inbox/model/inboxAsk";
import type {
  DockSide,
  ProjectTerminalDock,
} from "../../projects/model/projectTerminal";
import type { HarnessId, RuntimeMode } from "../../sessions/model/session";
import type { WorkspaceTab } from "./layout";

export type WorkspaceSessionStub = {
  inboxAsk?: InboxAskContext;
  id: string;
  cwd: string;
  harness: HarnessId;
  model: string;
  modelSettings: Record<string, string>;
  runtimeMode: RuntimeMode;
  title: string;
  providerSessionId?: string;
  providerAccountId?: string;
  branch?: string;
  worktreeCwd?: string;
  worktreeRemoved?: boolean;
};

export type WorkspaceSnapshot = {
  tabs: WorkspaceTab[];
  sessions: WorkspaceSessionStub[];
  activeTabId: string;
  projectCwd: string;
  projectTerminals: ProjectTerminalDock[];
  projectReturnTargets?: {
    projectPath: string;
    tabId?: string;
    paneId?: string;
  }[];
  lastDockSide?: DockSide;
};
