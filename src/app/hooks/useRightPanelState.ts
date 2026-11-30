import { useCallback, useRef, useState } from "react";

import {
  loadRightPanelOpen,
  loadRightPanelTab,
  loadRightPanelWidth,
  RIGHT_PANEL_WIDTH_DEFAULT,
  RIGHT_PANEL_WIDTH_MAX,
  RIGHT_PANEL_WIDTH_MIN,
  saveRightPanelOpen,
  saveRightPanelTab,
  saveRightPanelWidth,
  type RightPanelTab,
} from "../../features/settings/model/appearance";
import { useDragResize } from "../../shared/hooks/useDragResize";

/** Open state and persisted width of the inset right panel. */
export function useRightPanelState() {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(loadRightPanelOpen);
  const [tab, setTab] = useState<RightPanelTab>(loadRightPanelTab);
  // A closed panel keeps its contents until it has slid out.
  const [closing, setClosing] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;

  const show = useCallback((next: RightPanelTab) => {
    setTab(next);
    saveRightPanelTab(next);
    setOpen(true);
    setClosing(false);
    saveRightPanelOpen(true);
  }, []);

  const toggle = useCallback(() => {
    const next = !openRef.current;
    openRef.current = next;
    saveRightPanelOpen(next);
    setOpen(next);
    setClosing(!next);
  }, []);

  // Its handle sits on the left edge, so dragging left widens it.
  const resize = useDragResize({
    direction: "left",
    min: RIGHT_PANEL_WIDTH_MIN,
    max: () =>
      Math.min(RIGHT_PANEL_WIDTH_MAX, Math.floor(window.innerWidth * 0.5)),
    defaultWidth: RIGHT_PANEL_WIDTH_DEFAULT,
    initial: loadRightPanelWidth(),
    onCommit: saveRightPanelWidth,
  });
  const panelRef = useRef<HTMLDivElement | null>(null);
  const setPaneRef = resize.setPaneRef;
  const setRef = useCallback(
    (element: HTMLDivElement | null) => {
      panelRef.current = element;
      setPaneRef(element);
    },
    [setPaneRef],
  );

  return {
    host,
    setHost,
    open,
    tab,
    closing,
    setClosing,
    show,
    toggle,
    resize,
    panelRef,
    setRef,
  };
}
