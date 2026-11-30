import type { ComponentProps, ReactNode } from "react";

import type { SidebarTabId } from "../../features/settings/model/appearance";

import { TabVisitNav, DevModeSlot } from "./titleBarControls";
import { SidebarProjectPicker } from "./SidebarProjectRail";
import { SidebarTabs } from "./SidebarTabs";

type VisibleTab = Exclude<SidebarTabId, "inbox">;
type TabsProps = ComponentProps<typeof SidebarTabs<VisibleTab>>;
type PickerProps = ComponentProps<typeof SidebarProjectPicker>;

type Props = {
  railVisible: boolean;
  inset: boolean;
  titleBarAbove: boolean;
  compactRailVisible: boolean;
  compactProjectRail: boolean;
  workspaceHeader: ReactNode;
  tabs: TabsProps;
  picker: PickerProps | null;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onToggleProjectRail?: () => void;
};

/**
 * The sidebar's top edge: the rail header and tabs, or the compact shell's
 * drag strip, project picker and tabs.
 */
export function SidebarHeader({
  railVisible,
  inset,
  titleBarAbove,
  compactRailVisible,
  compactProjectRail,
  workspaceHeader,
  tabs,
  picker,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  onToggleProjectRail,
}: Props) {
  if (railVisible || inset) {
    return (
      <>
        {workspaceHeader}
        {/* The inset sidebar has no tabs: the project tools live in the
            right panel. */}
        {inset ? null : <SidebarTabs {...tabs} />}
      </>
    );
  }
  return (
    <>
      {titleBarAbove ? null : (
        <div
          className="flex h-10 shrink-0 select-none items-center border-b border-stroke pr-1.5"
          data-tauri-drag-region="deep"
        >
          <DevModeSlot />
          <TabVisitNav
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            onGoBack={onGoBack}
            onGoForward={onGoForward}
            onTogglePanel={
              compactProjectRail ? undefined : onToggleProjectRail
            }
          />
        </div>
      )}
      {compactRailVisible ? workspaceHeader : null}
      {picker && !compactRailVisible ? (
        <SidebarProjectPicker {...picker} />
      ) : null}
      {!compactRailVisible ? (
        <SidebarTabs
          {...tabs}
          className="flex h-9 shrink-0 items-center gap-px overflow-visible border-b border-stroke px-2"
        />
      ) : null}
    </>
  );
}
