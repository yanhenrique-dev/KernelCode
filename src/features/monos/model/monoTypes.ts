import type { LocaleKey } from "../../../shared/lib/locale";

/**
 * A Mono is a long-lived agent of its own: a name, a mascot and a color, one
 * conversation, and the projects it works on. It is not tied to any one of
 * them; it lives on the rail beside the projects and can be given more.
 */
export type Mono = {
  id: string;
  /** Its conversation; absent until it is first opened. */
  sessionId?: string;
  /** Replaces the mascot's own name. */
  name?: string;
  mascot: string;
  color: string;
  /** Project folders it works on, in the order they were added. */
  projects: string[];
  /** New sessions stay out of the project sidebar unless turned on. */
  showStartedSessionsInSidebar?: boolean;
  /** Files the sessions it starts into a sidebar folder named after it. */
  useSidebarFolders?: boolean;
  /** Superseded by SOUL.md; only read once, to seed it. */
  instructions?: string;
  /**
   * From when each project had its own Mono: the project whose agent folder
   * it inherits. The folder moves under its id the first time it is read.
   */
  legacyProject?: string;
};

/** One project a Mono works on, as the rail labels it. */
export type MonoProject = { path: string; name: string };

export type MonoLook = {
  /** The user's name for it, or its default: "MonoInvader", "MonoGhost". */
  name: string;
  mascot: string;
  color: string;
  projects: MonoProject[];
};

/** What the agent is doing right now, as the Monos roster shows it. */
export type MonoStatus = "working" | "needs-you" | "idle";

export type MonoState = {
  status: MonoStatus;
  /** Short present-tense note while working or waiting. */
  activity?: string;
};

/** Catalog keys for the status, for UI sites that translate in place. */
export const MONO_STATUS_KEYS: Record<MonoStatus, LocaleKey> = {
  working: "mono.status.working",
  "needs-you": "mono.status.needs_you",
  idle: "mono.status.idle",
};
