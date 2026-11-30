import { useCallback, useEffect, useRef, useState } from "react";

import {
  pruneSessionSelection,
  toggleSessionSelection,
} from "../../features/sessions/model/sessionSelection";
import { sessionListNavigationIds } from "../../features/sessions/model/sessionFolders";
import type { SidebarTabId } from "../../features/settings/model/appearance";

type SelectionEvent = {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
};

type Entries = Parameters<typeof sessionListNavigationIds>[0];

type Options = {
  tab: SidebarTabId;
  cwd: string;
  entries: Entries;
  searchNarrowed: boolean;
  sessionNavigationKey: string;
  activeListedSessionId?: string;
  onSelectSession: (sessionId: string) => void;
  setSessionMenu: (value: null) => void;
  closeDrawer: () => void;
};

/**
 * Multi-selection for the session list: click, shift range, ctrl toggle, the
 * anchor held across pages, pruning when the list narrows, and clearing on
 * Escape or a click outside the cards.
 */
export function useSidebarSessionSelection({
  tab,
  cwd,
  entries,
  searchNarrowed,
  sessionNavigationKey,
  activeListedSessionId,
  onSelectSession,
  setSessionMenu,
  closeDrawer,
}: Options) {
  const [selectedSessionIds, setSelectedSessionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const contextSelectionRef = useRef(false);
  const selectionAnchorRef = useRef<string | null>(null);

  useEffect(() => {
    if (tab !== "sessions") {
      selectionAnchorRef.current = null;
      setSelectedSessionIds(new Set());
      return;
    }
    const available = new Set(
      sessionNavigationKey ? sessionNavigationKey.split("\0") : [],
    );
    if (
      selectionAnchorRef.current &&
      !available.has(selectionAnchorRef.current)
    ) {
      selectionAnchorRef.current = null;
    }
    setSelectedSessionIds((current) =>
      pruneSessionSelection(current, available),
    );
  }, [cwd, sessionNavigationKey, tab]);

  useEffect(() => {
    if (selectedSessionIds.size === 0) return;
    const clear = () => {
      selectionAnchorRef.current = null;
      contextSelectionRef.current = false;
      setSelectedSessionIds(new Set());
      setSessionMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      clear();
    };
    // A pointer landing off the cards drops the selection; a menu acting on
    // it stays open, and the cards handle their own clicks.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const el = target instanceof Element ? target : null;
      if (el?.closest("[data-session-card],[data-popover-side]")) return;
      clear();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [selectedSessionIds.size, setSessionMenu]);

  const onSessionCardSelect = useCallback(
    (sessionId: string, event: SelectionEvent) => {
      contextSelectionRef.current = false;
      setSessionMenu(null);
      if (event.shiftKey) {
        const visibleIds = sessionListNavigationIds(entries, searchNarrowed);
        if (
          selectionAnchorRef.current &&
          !visibleIds.includes(selectionAnchorRef.current)
        ) {
          selectionAnchorRef.current = null;
        }
        const anchor =
          selectionAnchorRef.current ?? activeListedSessionId ?? sessionId;
        const start = visibleIds.indexOf(anchor);
        const end = visibleIds.indexOf(sessionId);
        const range =
          start < 0 || end < 0
            ? [sessionId]
            : visibleIds.slice(
                Math.min(start, end),
                Math.max(start, end) + 1,
              );
        selectionAnchorRef.current = start < 0 ? sessionId : anchor;
        setSelectedSessionIds((current) =>
          new Set(event.ctrlKey ? [...current, ...range] : range),
        );
        return;
      }
      selectionAnchorRef.current = sessionId;
      if (event.ctrlKey) {
        const next = toggleSessionSelection(selectedSessionIds, sessionId);
        if (next.size === 0) selectionAnchorRef.current = null;
        setSelectedSessionIds(next);
        return;
      }
      setSelectedSessionIds(new Set());
      closeDrawer();
      onSelectSession(sessionId);
    },
    [
      activeListedSessionId,
      closeDrawer,
      entries,
      onSelectSession,
      searchNarrowed,
      selectedSessionIds,
      setSessionMenu,
    ],
  );

  return {
    selectedSessionIds,
    setSelectedSessionIds,
    contextSelectionRef,
    selectionAnchorRef,
    onSessionCardSelect,
  };
}
