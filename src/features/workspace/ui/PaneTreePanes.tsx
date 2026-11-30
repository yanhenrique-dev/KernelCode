import type { PointerEvent, RefObject } from "react";
import type { PaneDrop } from "../model/paneDrop";
import { PaneTreePane } from "./PaneTreePane";
import type { PaneEnterFrom, RenderedPane } from "./paneSlideModel";
import type { PaneTreeProps } from "./paneTreeTypes";

type PaneTreePanesProps = {
  tree: PaneTreeProps;
  rendered: readonly RenderedPane[];
  drop: PaneDrop | null;
  inSplit: boolean;
  paneDragStartFor: (
    paneId: string,
  ) => (event: PointerEvent<HTMLElement>) => void;
  enteringPanes: RefObject<Map<string, PaneEnterFrom>>;
};

/** Renders every leaf of the tree, including panes still sliding out. */
export function PaneTreePanes({
  tree,
  rendered,
  drop,
  inSplit,
  paneDragStartFor,
  enteringPanes,
}: PaneTreePanesProps) {
  // Review undo is locked by any *other* busy session in the same working
  // copy; collect the candidates once instead of rescanning every session for
  // every pane in the tree.
  const busySessions = tree.sessions.filter((candidate) => candidate.busy);

  return (
    <>
      {rendered.map(({ leaf, leaving }) => {
        const editorPane = leaving
          ? leaving.pane
          : tree.editorPanes.find((pane) => pane.id === leaf.id);
        const session = leaving
          ? undefined
          : tree.sessions.find((entry) => entry.id === leaf.id);
        const dragging = drop?.fromId === leaf.id;
        const onPaneDragStart =
          inSplit && !leaving ? paneDragStartFor(leaf.id) : undefined;
        return (
          <PaneTreePane
            key={leaf.id}
            tree={tree}
            leaf={leaf}
            leaving={leaving}
            editorPane={editorPane}
            session={session}
            busySessions={busySessions}
            inSplit={inSplit}
            dragging={dragging}
            drop={drop}
            enteringPanes={enteringPanes}
            onPaneDragStart={onPaneDragStart}
          />
        );
      })}
    </>
  );
}
