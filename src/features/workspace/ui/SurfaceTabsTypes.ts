import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { FilePaneTab } from "../model/layout";

export type SurfaceTabsProps = {
  files: FilePaneTab[];
  activeFileId: string;
  dirtyFileIds: Set<string>;
  fileErrorCounts: Map<string, number>;
  onSelectFile: (fileId: string) => void;
  onCloseFile: (fileId: string) => void;
  onCloseOtherFiles: (fileId: string) => void;
  /** Double-click makes a preview tab permanent. */
  onPinFile?: (fileId: string) => void;
  onReorder: (ids: string[]) => void;
  onPaneDragStart?: (event: ReactPointerEvent<HTMLElement>) => void;
  label?: string;
  trailing?: ReactNode;
};

export type SurfaceTabPresentation = {
  name: string;
  label: string;
  iconName: string;
  tooltip: string;
};

export type SurfaceTabMenu = {
  x: number;
  y: number;
  fileId: string;
};

export type SurfaceTabsListProps = Omit<SurfaceTabsProps, "trailing"> & {
  onContextMenu: (fileId: string, x: number, y: number) => void;
};
