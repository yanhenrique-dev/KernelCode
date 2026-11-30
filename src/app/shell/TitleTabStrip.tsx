import type { WheelEvent as ReactWheelEvent } from "react";
import type { TabMotionEntry } from "../../features/workspace/hooks/useTabCloseMotion";
import type { TitleTabDrop } from "../../features/workspace/model/paneDrop";
import type { Tab } from "../../features/workspace/model/titleTab";
import type { SortableApi } from "./TitleTabItem";
import { TitleTabSlot } from "./TitleTabSlot";
import {
  TabStripChevrons,
  TabStripNewSessionButton,
} from "./TabStripOverflowControls";

export type TitleTabStripProps = {
  displayed: TabMotionEntry<Tab>[];
  tabCount: number;
  activeId: string;
  inset: boolean;
  canDrag: boolean;
  sortable: SortableApi;
  paneToTabDrop: TitleTabDrop | null;
  setTabStripRef: (el: HTMLDivElement | null) => void;
  activeTabRef: { current: HTMLDivElement | null };
  tabOverflow: { left: boolean; right: boolean };
  onScrollTabs: (direction: -1 | 1) => void;
  onWheel: (event: ReactWheelEvent<HTMLDivElement>) => void;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onPinFile?: (fileId: string) => void;
  onTabContextMenu: (tabId: string, x: number, y: number) => void;
  onNewSession?: () => void;
  tabNodeRef: (id: string) => (node: HTMLElement | null) => void;
  finishMotion: (id: string) => void;
};

/** The scrollable title tab strip, its edge chevrons and the inset new-session
    button. */
export function TitleTabStrip({
  displayed,
  tabCount,
  activeId,
  inset,
  canDrag,
  sortable,
  paneToTabDrop,
  setTabStripRef,
  activeTabRef,
  tabOverflow,
  onScrollTabs,
  onWheel,
  onSelect,
  onClose,
  onPinFile,
  onTabContextMenu,
  onNewSession,
  tabNodeRef,
  finishMotion,
}: TitleTabStripProps) {
  return (
    <div
      className="relative h-full min-w-0 flex-1 overflow-hidden"
      onWheel={onWheel}
    >
      <TabStripChevrons overflow={tabOverflow} onScroll={onScrollTabs} />
      <div
        ref={setTabStripRef}
        data-title-tab-strip
        className="scrollbar-none flex h-full min-w-0 cursor-default items-center gap-0.5 overflow-x-auto overflow-y-hidden overscroll-none pl-1.5 pr-2.5"
      >
        {displayed.map((entry) => (
          <TitleTabSlot
            key={entry.item.id}
            entry={entry}
            tabCount={tabCount}
            activeId={activeId}
            canDrag={canDrag}
            sortable={sortable}
            paneToTabDrop={paneToTabDrop}
            onSelect={onSelect}
            onClose={onClose}
            onPinFile={onPinFile}
            onTabContextMenu={onTabContextMenu}
            tabNodeRef={tabNodeRef}
            activeTabRef={activeTabRef}
            finishMotion={finishMotion}
          />
        ))}
        {inset && onNewSession ? (
          // Sized and plated like an inactive tab beside it. Classic
          // keeps the + at the title bar's right edge instead.
          <TabStripNewSessionButton onClick={onNewSession} />
        ) : null}
      </div>
    </div>
  );
}
