import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

type Props = {
  /** Key of the highlighted row. Rows carry `data-menu-row="<key>"`. */
  activeKey: string | null;
  /**
   * The list the rows live in. The parent passes it as state, because a ref
   * is not attached yet when this component's layout effect runs.
   */
  container: HTMLElement | null;
};

type View = {
  top: number;
  height: number;
  visible: boolean;
  /** Top of the last teleport, so only that position skips the slide. */
  instantTop: number | null;
  /** How long the next top/height move should take. */
  duration: number;
  /** Bumped on every placement so the fill's entrance can restart. */
  run: number;
};

const STEP_MS = 150;
const EXTRA_ROW_MS = 26;
const MAX_STEP_MS = 280;
const TELEPORT_ROWS = 6;

function findRow(container: HTMLElement, key: string): HTMLElement | null {
  // Iteration instead of an interpolated selector: a key with a quote used to
  // throw inside querySelector and leave the pill blank.
  for (const row of container.querySelectorAll<HTMLElement>(
    "[data-menu-row]",
  )) {
    if (row.getAttribute("data-menu-row") === key) return row;
  }
  return null;
}

function resolveRow(
  container: HTMLElement,
  activeKey: string | null,
  lastRow: { current: { key: string | null; node: HTMLElement | null } },
): HTMLElement | null {
  if (activeKey == null) return null;
  if (
    lastRow.current.key === activeKey &&
    lastRow.current.node?.isConnected &&
    container.contains(lastRow.current.node)
  ) {
    return lastRow.current.node;
  }
  return findRow(container, activeKey);
}

/**
 * The highlight behind a menu row, sliding from one row to the next.
 *
 * The open-claude-ui segmented control moves a pill between options; here the
 * same physics run down a vertical list, so the highlight travels instead of
 * blinking on and off. The rows keep their own background empty and the pill
 * carries it, which is why a row only needs `data-menu-row` to be reachable.
 *
 * Placement is synchronous: the pill mounts in the same commit as the menu.
 * Long jumps teleport instead of sweeping every row in between.
 */
export function SlidingMenuHighlight({ activeKey, container }: Props) {
  const [view, setView] = useState<View | null>(null);
  // Rows are found by walking [data-menu-row]; remember the last hit so an
  // unchanged key does not re-scan the whole list on every commit.
  const lastRow = useRef<{ key: string | null; node: HTMLElement | null }>({
    key: null,
    node: null,
  });

  // No dependency list on purpose: every parent commit can move the rows
  // (filter, section collapse, height change) without the key changing, and
  // the rect read is cheap. The guard below returns `previous` when nothing
  // moved, so this cannot loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!container) {
      setView(null);
      lastRow.current = { key: null, node: null };
      return;
    }
    const row = resolveRow(container, activeKey, lastRow);
    lastRow.current = { key: activeKey, node: row };
    if (!row) {
      // Keep the box mounted while it fades out; unmounting it would blink.
      setView((previous) =>
        previous?.visible
          ? { ...previous, visible: false, instantTop: null }
          : previous,
      );
      return;
    }
    const rowRect = row.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    // Absolute children sit on the padding box, so skip the container border.
    const top =
      rowRect.top -
      containerRect.top -
      container.clientTop +
      container.scrollTop;
    setView((previous) => {
      const visible = previous?.visible === true;
      if (
        visible &&
        previous.top === top &&
        previous.height === rowRect.height
      ) {
        return previous;
      }
      const rowsMoved = visible
        ? Math.round(
            Math.abs(top - previous.top) /
              Math.max(rowRect.height, previous.height, 1),
          )
        : 1;
      // A pill that faded out reappears where the new row is, without
      // sliding across the list from its old position.
      const instant = !visible || rowsMoved > TELEPORT_ROWS;
      return {
        top,
        height: rowRect.height,
        visible: true,
        instantTop: instant ? top : null,
        duration: Math.min(
          STEP_MS + Math.max(0, rowsMoved - 1) * EXTRA_ROW_MS,
          MAX_STEP_MS,
        ),
        run: (previous?.run ?? 0) + 1,
      };
    });
  });

  // A row resized outside React (font load, window resize) still moves the
  // pill. The observer only bumps a render; the layout effect measures.
  useLayoutEffect(() => {
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setView((previous) => (previous ? { ...previous } : previous));
    });
    observer.observe(container);
    const row = resolveRow(container, activeKey, lastRow);
    if (row) observer.observe(row);
    return () => observer.disconnect();
  }, [activeKey, container]);

  if (!view) return null;

  const instant = view.instantTop === view.top;

  return (
    <span
      aria-hidden
      data-menu-highlight-pill
      data-motion={instant ? "instant" : "move"}
      data-run={view.run}
      className="menu-highlight-pill pointer-events-none absolute inset-x-0 top-0 z-0 rounded-lg"
      style={
        {
          // Compositor-only movement: animating `top` forced layout every
          // frame while the surrounding list re-renders.
          transform: `translate3d(0, ${view.top}px, 0)`,
          height: view.height,
          opacity: view.visible ? 1 : 0,
          "--menu-pill-duration": `${view.duration}ms`,
        } as CSSProperties
      }
    >
      {/* The fill is keyed by placement: a remount restarts the squash/arrive
          animation, while the outer node keeps its transform transition. */}
      <span
        key={view.run}
        className="menu-highlight-pill-fill bg-selection"
      />
    </span>
  );
}
