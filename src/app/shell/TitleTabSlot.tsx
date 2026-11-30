import type { TabMotionEntry } from "../../features/workspace/hooks/useTabCloseMotion";
import type { TitleTabDrop } from "../../features/workspace/model/paneDrop";
import type { Tab } from "../../features/workspace/model/titleTab";
import { TabWidthMotion } from "../../shared/ui/TabWidthMotion";
import { TitleTabItem, type SortableApi } from "./TitleTabItem";
import { titleTabClosable } from "./titleTabPolicy";

type Props = {
  entry: TabMotionEntry<Tab>;
  tabCount: number;
  activeId: string;
  canDrag: boolean;
  sortable: SortableApi;
  paneToTabDrop: TitleTabDrop | null;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onPinFile?: (fileId: string) => void;
  onTabContextMenu: (tabId: string, x: number, y: number) => void;
  tabNodeRef: (id: string) => (node: HTMLElement | null) => void;
  activeTabRef: { current: HTMLDivElement | null };
  finishMotion: (id: string) => void;
};

/** One tab slot: pane-drop hint plus the open/close width animation. */
export function TitleTabSlot({
  entry,
  tabCount,
  activeId,
  canDrag,
  sortable,
  paneToTabDrop,
  onSelect,
  onClose,
  onPinFile,
  onTabContextMenu,
  tabNodeRef,
  activeTabRef,
  finishMotion,
}: Props) {
  const tab = entry.item;

  const shell = (
    <div
      ref={entry.closing ? undefined : tabNodeRef(tab.id)}
      className={
        entry.closing || entry.opening
          ? "relative flex h-full w-full min-w-0 overflow-hidden items-center"
          : "relative flex h-full w-56 min-w-36 shrink cursor-default items-center"
      }
      data-title-tab-id={entry.closing ? undefined : tab.id}
      data-tab-slot-id={entry.closing ? undefined : tab.id}
      data-tauri-drag-region="false"
    >
      {!entry.closing && paneToTabDrop?.targetTabId === tab.id ? (
        <span
          data-pane-tab-drop-hint
          className={`pointer-events-none absolute inset-y-1 z-50 w-0.5 rounded-full bg-accent shadow-[0_0_8px_var(--color-accent)] ${
            paneToTabDrop.position === "before" ? "left-0" : "right-0"
          }`}
        />
      ) : null}
      <TitleTabItem
        tab={tab}
        active={!entry.closing && tab.id === activeId}
        closable={!entry.closing && titleTabClosable(tab, tabCount)}
        canDrag={!entry.closing && canDrag}
        sortable={sortable}
        onSelect={onSelect}
        onClose={onClose}
        onPinFile={onPinFile}
        onContextMenu={(tabId, event) =>
          onTabContextMenu(tabId, event.clientX, event.clientY)
        }
        itemRef={
          !entry.closing && tab.id === activeId
            ? (el) => {
                activeTabRef.current = el;
              }
            : undefined
        }
      />
    </div>
  );

  if (entry.closing || entry.opening) {
    return (
      <TabWidthMotion
        phase={entry.closing ? "closing" : "opening"}
        width={entry.width}
        onFinish={() => finishMotion(tab.id)}
      >
        {shell}
      </TabWidthMotion>
    );
  }

  return <div className="contents">{shell}</div>;
}
