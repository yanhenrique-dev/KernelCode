import { memo, useEffect, useRef, useState } from "react";
import {
  layoutLeaves,
  layoutSashes,
  setSplitRatio,
  type LayoutNode,
} from "../model/layout";
import { sessionWorkCwd, type Session } from "../../sessions/model/session";
import { PaneSash } from "./PaneSash";
import { PaneTreePanes } from "./PaneTreePanes";
import type { PaneTreeProps as Props } from "./paneTreeTypes";
import { usePaneDrag } from "./usePaneDrag";
import { usePaneSlide } from "./usePaneSlide";

function PaneTreeComponent(props: Props) {
  const { visible, layout, onRatio, onFocus, onMovePane, onDetachPane } = props;
  const treeRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const [draft, setDraft] = useState<LayoutNode | null>(null);
  const { drop, paneDragStartFor } = usePaneDrag({
    visible,
    onFocus,
    onMovePane,
    onDetachPane,
  });

  useEffect(() => {
    setDraft(null);
  }, [layout]);

  const tree = draft ?? layout;
  const leaves = layoutLeaves(tree);
  const sashes = layoutSashes(tree);
  const { rendered, enteringPanes } = usePaneSlide({
    visible,
    draft,
    leaves,
    editorPanes: props.editorPanes,
    treeRef,
  });
  // A closing pane still counts until it has slid out.
  const inSplit = rendered.length > 1;

  return (
    <div ref={treeRef} className="relative h-full min-h-0 min-w-0">
      <PaneTreePanes
        tree={props}
        rendered={rendered}
        drop={drop}
        inSplit={inSplit}
        paneDragStartFor={paneDragStartFor}
        enteringPanes={enteringPanes}
      />
      {sashes.map((sash) => (
        <PaneSash
          key={`${sash.splitId}:${sash.index}`}
          sash={sash}
          containerRef={treeRef}
          onPreview={(ratio) =>
            setDraft(
              setSplitRatio(layoutRef.current, sash.splitId, sash.index, ratio),
            )
          }
          onCommit={(ratio) => {
            setDraft(null);
            onRatio(sash.splitId, sash.index, ratio);
          }}
          onCancel={() => setDraft(null)}
        />
      ))}
    </div>
  );
}

/** What review undo locking reads from sessions outside this tree. */
function busyWorkCwds(sessions: readonly Session[]): string {
  return sessions
    .filter((session) => session.busy)
    .map((session) => `${session.id}\0${sessionWorkCwd(session)}`)
    .join("\n");
}

/**
 * Hidden trees never re-render. A visible one skips the `sessions` rebuild
 * that another tab's stream causes, re-rendering only when its own panes'
 * sessions or the busy set it reads change.
 */
function samePaneTreeProps(previous: Props, next: Props): boolean {
  if (!previous.visible && !next.visible) return true;
  const keys = Object.keys(next) as (keyof Props)[];
  if (keys.length !== Object.keys(previous).length) return false;
  for (const key of keys) {
    if (key !== "sessions" && previous[key] !== next[key]) return false;
  }
  if (previous.sessions === next.sessions) return true;
  for (const leaf of layoutLeaves(next.layout)) {
    // File panes read the whole list.
    if (next.editorPanes.some((pane) => pane.id === leaf.id)) return false;
    const before = previous.sessions.find((entry) => entry.id === leaf.id);
    const after = next.sessions.find((entry) => entry.id === leaf.id);
    if (before !== after) return false;
  }
  return busyWorkCwds(previous.sessions) === busyWorkCwds(next.sessions);
}

export const PaneTree = memo(PaneTreeComponent, samePaneTreeProps);
