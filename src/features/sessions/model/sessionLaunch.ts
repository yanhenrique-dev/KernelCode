import type {
  Attachment,
  HarnessId,
  RuntimeMode,
  WorkspaceMode,
} from "./session";

/** A session launch requested by the workspace or by a Mono's operator. */
export type SessionLaunch = {
  /** Mono's visibility preference, captured before creating the session. */
  sidebarHidden?: boolean;
  prompt: string;
  /** Create an unsent user draft instead of starting an agent turn. */
  draft?: boolean;
  /** Turn mode picked with a leading composer command. */
  intent?: "plan" | "orchestrate";
  cwd: string;
  harness: HarnessId;
  /** Missing means the harness default, resolved by the workspace. */
  model?: string;
  modelSettings?: Record<string, string>;
  runtimeMode?: RuntimeMode;
  attachments?: Attachment[];
  workspaceMode?: WorkspaceMode;
  worktreeBase?: string;
  worktreeCwd?: string;
  /** Bring the new session forward instead of starting it quietly. */
  reveal: boolean;
};
