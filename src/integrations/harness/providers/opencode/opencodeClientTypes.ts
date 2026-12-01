/** Domain types shared by the OpenCode client modules. */

export type OpenCodeSession = {
  id: string;
  parentID?: string;
  directory?: string;
  title?: string;
};

export type OpenCodePromptPart =
  | { type: "text"; text: string }
  | { type: "file"; mime: string; filename: string; url: string };

/** A skill attached to a v2 prompt; the server loads its body by id. */
export type OpenCodeSkillAttachment = {
  id: string;
};

/** Inputs shared by the two prompt admission variants. */
export type PromptAdmissionInput = {
  sessionID: string;
  model: { providerID: string; modelID: string };
  agent?: string;
  variant?: string;
  parts: OpenCodePromptPart[];
  skills?: OpenCodeSkillAttachment[];
};

export type OpenCodeMessage = {
  info?: Record<string, unknown>;
  parts?: unknown[];
};

/** A config directory or document, in the order the server reads them. */
export type OpenCodeConfigEntry =
  | { type: "directory"; path: string }
  | { type: "document"; path: string; info: Record<string, unknown> };

/** A plugin the server loaded, with where it came from and its state. */
export type OpenCodePlugin = {
  id: string;
  source: {
    type: string;
    target?: string;
    version?: string;
    path?: string;
    /** The registry has a newer version for this package plugin. */
    outdated?: boolean;
    /** An update is in progress for this package plugin. */
    updating?: boolean;
  };
  features?: Record<string, unknown>;
  state?: { status?: string; error?: string; ref?: string };
};

/** A slash command the server owns: built-in or read from its config. */
export type OpenCodeCommand = {
  name: string;
  description?: string;
};

/** A skill the server registered for this directory. */
export type OpenCodeSkill = {
  id: string;
  name: string;
  description: string;
  path: string;
};

/** A shell command the server started, running or already exited. */
export type OpenCodeShell = {
  id: string;
  status: "running" | "exited" | "timeout" | "killed" | string;
  command: string;
  cwd?: string;
  exit?: number;
  signal?: string;
  startedAt?: number;
  completedAt?: number;
};

/** A configured MCP server and the state the server reports for it. */
export type OpenCodeMcpServer = {
  name: string;
  /** connected, pending, disabled, failed or needs_auth. */
  status: string;
  error?: string;
  title?: string;
};

/**
 * State the provider needs reconciled after a dropped stream reopens. The
 * client owns the HTTP reads and the wire-to-event mapping; the provider owns
 * the live turn and the subagent ancestry.
 */
export type OpenCodeResyncOptions = {
  /** The OpenCode session bound to this stream. */
  sessionID: string;
  /** True while an admitted prompt waits for a terminal event. */
  turnPending: () => boolean;
  /** The awaited inbox id, re-emitted so a resynced terminal can settle it. */
  awaitedInboxID?: () => string | undefined;
  /** True for the bound session and its subagent descendants. */
  ownsSession: (sessionID: string) => Promise<boolean>;
};
