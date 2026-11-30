import { useMemo, useRef, type RefObject } from "react";
import type { PaneEdge } from "../../features/workspace/model/layout";
import {
  paneDropFromPoint,
  setExternalPaneDrop,
} from "../../features/workspace/model/paneDrop";
import type { Tab } from "../../features/workspace/model/titleTab";
import type { ReorderExternalDrop } from "../../shared/hooks/useAnimatedReorder";

/** How far below the tab bar a dragged tab must go before it targets a pane. */
const PANE_DROP_PULL = 32;

type Options = {
  tabs: readonly Tab[];
  activeId: string;
  tabStripRef: RefObject<HTMLDivElement | null>;
  onPlaceOnPane?: (tabId: string, targetId: string, edge: PaneEdge) => void;
};

/**
 * Turns a drag out of the tab strip into a pane drop. A sideways drag sags,
 * so only a deliberate pull below the tab bar targets a pane. Once armed it
 * stays armed until the pointer is back over the tabs.
 */
export function useTitlePaneDrop({
  tabs,
  activeId,
  tabStripRef,
  onPlaceOnPane,
}: Options): ReorderExternalDrop<string> | undefined {
  const paneDropArmed = useRef(false);
  const appTabIds = useMemo(
    () =>
      new Set(
        tabs.filter((tab) => tab.appView || tab.mono).map((tab) => tab.id),
      ),
    [tabs],
  );

  return useMemo(() => {
    const pulledBelowTabs = (event: PointerEvent) => {
      const bottom = tabStripRef.current?.getBoundingClientRect().bottom ?? 0;
      if (event.clientY <= bottom) paneDropArmed.current = false;
      else if (event.clientY >= bottom + PANE_DROP_PULL)
        paneDropArmed.current = true;
      return paneDropArmed.current;
    };

    return onPlaceOnPane
      ? {
          onMove: (tabId, event) => {
            if (appTabIds.has(tabId)) return false;
            if (tabId === activeId || !pulledBelowTabs(event)) {
              setExternalPaneDrop(null);
              return false;
            }
            const over = paneDropFromPoint(event.clientX, event.clientY);
            setExternalPaneDrop({
              fromId: tabId,
              overId: over?.id ?? null,
              edge: over?.edge ?? "left",
            });
            return over != null;
          },
          onDrop: (tabId, event) => {
            if (appTabIds.has(tabId)) return false;
            if (tabId === activeId || !pulledBelowTabs(event)) return false;
            const over = paneDropFromPoint(event.clientX, event.clientY);
            if (!over) return false;
            onPlaceOnPane(tabId, over.id, over.edge);
            return true;
          },
          onEnd: () => {
            paneDropArmed.current = false;
            setExternalPaneDrop(null);
          },
        }
      : undefined;
  }, [activeId, appTabIds, onPlaceOnPane, tabStripRef]);
}
