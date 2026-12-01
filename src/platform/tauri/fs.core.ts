import { invoke as invokeLocal } from "./invoke";
import { REMOTE_PATH_PREFIX } from "../../shared/lib/remotePaths";

/** Shared shapes and machine routing for the filesystem bridge. */

export type FsEntry = {
  name: string;
  path: string;
  isDir: boolean;
  ignored: boolean;
};

export type ProjectLocation = {
  path: string;
  identity: string;
};

export type ExternalEditor = {
  id: string;
  name: string;
};

export type ProjectFile = {
  name: string;
  path: string;
  relative: string;
  isDir?: boolean;
};

export type DiscoveredSkill = {
  id: string;
  name: string;
  description: string;
  path: string;
  scope: "project" | "user" | "builtin";
  source: "agents" | "opencode" | "claude" | "kernelcode";
};

export type GitDiffStats = {
  files: number;
  additions: number;
  deletions: number;
};

export type GitChangedFile = {
  path: string;
  relative: string;
  status: "modified" | "added" | "deleted" | "untracked" | string;
  additions: number;
  deletions: number;
  staged: boolean;
  unstaged: boolean;
};

export type GitDiffIndex = {
  branch: string | null;
  head: string | null;
  files: GitChangedFile[];
  additions: number;
  deletions: number;
  remote: string | null;
  upstream: string | null;
  defaultBranch: string | null;
  ahead: number;
  behind: number;
  aheadOfDefault: number;
  headPushed: boolean;
};

export type GitFileDiff = {
  path: string;
  relative: string;
  status: string;
  original: string;
  current: string;
  binary: boolean;
  tooLarge: boolean;
};

export type GitFileDiffKind = "staged" | "unstaged";

export type GitHistoryRef = {
  name: string;
  kind: "local" | "remote" | "tag" | string;
};

export type GitHistoryCommit = {
  sha: string;
  shortSha: string;
  parents: string[];
  author: string;
  timestamp: number;
  subject: string;
  refs: GitHistoryRef[];
  head: boolean;
};

export type GitHistory = {
  head: string | null;
  commits: GitHistoryCommit[];
};

export type GitFileLocation = { root: string; relative: string };

export type GitStagedContext = {
  branch: string | null;
  summary: string;
  patch: string;
};

export type GitRangeContext = {
  base: string;
  head: string;
  commitSummary: string;
  diffSummary: string;
  diffPatch: string;
};

export type GitPr = {
  number: number;
  title: string;
  url: string;
  state: string;
};

export type GitBranchInfo = {
  name: string;
  current: boolean;
  remote: string | null;
};

export type GitBranches = {
  current: string | null;
  detached: boolean;
  branches: GitBranchInfo[];
};

export type FileMtime = {
  path: string;
  mtimeMs: number | null;
};

export type GeneratedImageAsset = {
  path: string;
  mimeType: string;
  size: number;
};

/** Runs a bridge command on the machine that owns a workspace path. */
type RemoteCommandRunner = (
  command: string,
  args: Record<string, unknown>,
) => Promise<unknown>;
let remoteRunner: RemoteCommandRunner | undefined;

/** Set once by the connections feature, which knows the connected machines. */
export function setRemoteCommandRunner(runner: RemoteCommandRunner): void {
  remoteRunner = runner;
}

const isRemotePath = (value: unknown): boolean =>
  typeof value === "string"
    ? value.startsWith(REMOTE_PATH_PREFIX)
    : Array.isArray(value) && value.some(isRemotePath);
const PATH_ARGS = [
  "path",
  "cwd",
  "parent",
  "from",
  "destParent",
  "paths",
] as const;

/** Runs a command on the machine that owns its paths, so the same file and
 * Git UI works for a local project and one on a connected machine. */
export function invokeWorkspace<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const options = args?.options;
  const remoteOptions =
    options && typeof options === "object" && !Array.isArray(options)
      ? isRemotePath((options as Record<string, unknown>).cwd)
      : false;
  if (
    args &&
    (PATH_ARGS.some((key) => isRemotePath(args[key])) || remoteOptions)
  ) {
    if (!remoteRunner)
      return Promise.reject(
        new Error("Connect this project’s machine to open its files."),
      );
    return remoteRunner(command, args) as Promise<T>;
  }
  return invokeLocal<T>(command, args);
}

/** Alias for the bridge's own modules; not part of the public facade. */
export const invoke = invokeWorkspace;
