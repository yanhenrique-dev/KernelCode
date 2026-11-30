import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
} from "react";

import type { PaneEdge } from "../../workspace/model/layout";
import type { SessionSummary } from "../data/sessionStore";
import type { SessionListDropTarget } from "../model/sessionFolders";
import type { LinkedWorkItem } from "../model/session";

/** The modifier keys a card forwards to the sidebar's selection policy. */
export type SessionCardSelection = {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
};

export type SessionCardProps = {
  session: SessionSummary;
  isActive: boolean;
  isSelected: boolean;
  busy: boolean;
  done: boolean;
  linkedUpdate: boolean;
  needsApproval: boolean;
  dropTarget?: boolean;
  compact?: boolean;
  /** One line: status dot, provider mark, title and time, for the inset
   * layout's list. */
  dense?: boolean;
  /** A session another one started, on the rail under it: a smaller, muted
   * title like an orchestrator's agent rows. */
  nested?: boolean;
  /** How many listed sessions this one started through /operator. */
  startedCount?: number;
  /** Whether those sessions are showing on the rail below. */
  startedOpen?: boolean;
  /** One of those sessions is the one in view or chosen, so this row keeps
   * its hover fill as the group's head. */
  startedInView?: boolean;
  /** Shows the model as its provider's mark beside the branch, so the title
   * shares its row with the time and the card is a line shorter. */
  modelInFooter?: boolean;
  /** Stands in for the time, for a session with no state of its own to show. */
  statusLabel?: string;
  /** Names its project before the branch, where sessions span several. */
  project?: string;
  now: number;
  onSelect: (sessionId: string, event: SessionCardSelection) => void;
  onOpenWorkItem?: (item: LinkedWorkItem, sessionId: string) => void;
  onPrefetch?: (sessionId: string) => void;
  onPlaceOnPane?: (sessionId: string, targetId: string, edge: PaneEdge) => void;
  onListDrop?: (draggedId: string, target: SessionListDropTarget) => void;
  onListDropTargetChange?: (target: SessionListDropTarget | null) => void;
  onContextMenu?: (
    sessionId: string,
    e: ReactMouseEvent<HTMLDivElement>,
  ) => void;
  onArchive?: (sessionId: string, archived: boolean) => void;
  onRename?: (sessionId: string) => void;
  onDelete?: (sessionId: string) => void;
};

/** Derived, rendered data shared by the card's body and its meta row. */
export type SessionCardView = {
  dense: boolean;
  nested: boolean;
  isActive: boolean;
  isSelected: boolean;
  busy: boolean;
  done: boolean;
  draft: boolean;
  linkedUpdate: boolean;
  needsApproval: boolean;
  modelInFooter: boolean;
  startedCount: number;
  expandable: boolean;
  markHover: string;
  headerRow: boolean;
  title: string;
  model: string | null;
  gitLabel: string;
  time: string;
  statusLabel?: string;
  project?: string;
  status: ReactNode;
  previewOpen: boolean;
  previewId: string;
  orchestrationExpanded: boolean;
};

/** Callbacks the selectable interior needs from the card. */
export type SessionCardBodyActions = {
  onSelect: (sessionId: string, event: SessionCardSelection) => void;
  onOpenWorkItem?: (item: LinkedWorkItem, sessionId: string) => void;
  onArchive?: (sessionId: string, archived: boolean) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onShowPreview: () => void;
  onClosePreview: () => void;
};
