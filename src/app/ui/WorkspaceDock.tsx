import { type ComponentProps } from "react";

import { sameProjectPath } from "../../features/projects/model/recents";
import type { ProjectTerminalDock as ProjectTerminal } from "../../features/projects/model/projectTerminal";
import { ProjectTerminalDock } from "../../features/terminal/ui/ProjectTerminalDock";

type DockProps = ComponentProps<typeof ProjectTerminalDock>;

type Props = {
  docks: ProjectTerminal[];
  closingShown: boolean;
  monoCovers: boolean;
  projectCwd: string;
  focused: boolean;
  onFocus: DockProps["onFocus"];
  onHide: DockProps["onHide"];
  onSideChange: DockProps["onSideChange"];
  onSizePaint: DockProps["onSizePaint"];
  onSizeCommit: DockProps["onSizeCommit"];
  onAddTerminal: DockProps["onAddTerminal"];
  onSelectTerminal: DockProps["onSelectTerminal"];
  onCloseTerminal: DockProps["onCloseTerminal"];
  onCloseOtherTerminals: DockProps["onCloseOtherTerminals"];
  onReorderTerminals: DockProps["onReorderTerminals"];
  onTerminalMetaChange: DockProps["onTerminalMetaChange"];
};

/** One persisted project terminal dock per project, all sharing a grid slot. */
export function WorkspaceDock({
  docks,
  closingShown,
  monoCovers,
  projectCwd,
  focused,
  onFocus,
  onHide,
  onSideChange,
  onSizePaint,
  onSizeCommit,
  onAddTerminal,
  onSelectTerminal,
  onCloseTerminal,
  onCloseOtherTerminals,
  onReorderTerminals,
  onTerminalMetaChange,
}: Props) {
  return (
    <>
      {docks.map((dock) => {
        const show =
          (dock.open || closingShown) &&
          !monoCovers &&
          sameProjectPath(dock.projectPath, projectCwd);
        return (
          <div
            key={dock.projectPath}
            className={
              show
                ? "h-full min-h-0 min-w-0 w-full overflow-hidden"
                : "hidden"
            }
            style={show ? { gridArea: "dock" } : undefined}
            aria-hidden={!show}
            inert={!show || undefined}
            data-dock-shown={show ? "" : undefined}
          >
            <ProjectTerminalDock
              dock={dock}
              focused={show && focused}
              onFocus={onFocus}
              onHide={onHide}
              onSideChange={onSideChange}
              onSizePaint={onSizePaint}
              onSizeCommit={onSizeCommit}
              onAddTerminal={onAddTerminal}
              onSelectTerminal={onSelectTerminal}
              onCloseTerminal={onCloseTerminal}
              onCloseOtherTerminals={onCloseOtherTerminals}
              onReorderTerminals={onReorderTerminals}
              onTerminalMetaChange={onTerminalMetaChange}
            />
          </div>
        );
      })}
    </>
  );
}
