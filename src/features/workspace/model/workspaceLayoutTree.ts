/**
 * Split-tree operations: split, remove, focus, resize, and leaf queries.
 * Parent splits collapse when a removal leaves a single child.
 */
import type {
  LayoutNode,
  SplitDir,
  SurfaceKind,
  WorkspaceTab,
} from "./workspaceLayoutTypes";
import { surfacePanes, withSurfacePanes } from "./workspaceLayoutPanes";

export function leaf(sessionId: string): LayoutNode {
  return { type: "leaf", id: sessionId };
}

const MIN_SIZE = 0.08;

function equalSizes(n: number): number[] {
  return Array.from({ length: n }, () => 1 / n);
}

export function normalize(sizes: number[]): number[] {
  const total = sizes.reduce((sum, n) => sum + n, 0);
  if (total <= 0) return equalSizes(sizes.length);
  return sizes.map((n) => n / total);
}

export function splitPane(
  node: LayoutNode,
  focusedId: string,
  dir: SplitDir,
  newSessionId: string,
): LayoutNode {
  return splitPaneRelative(node, focusedId, dir, newSessionId, false);
}

export function splitPaneRelative(
  node: LayoutNode,
  focusedId: string,
  dir: SplitDir,
  newSessionId: string,
  before: boolean,
): LayoutNode {
  if (node.type === "leaf") {
    if (node.id !== focusedId) return node;
    return {
      type: "split",
      id: crypto.randomUUID(),
      dir,
      children: before
        ? [leaf(newSessionId), node]
        : [node, leaf(newSessionId)],
      sizes: [0.5, 0.5],
    };
  }

  const direct = node.children.findIndex(
    (child) => child.type === "leaf" && child.id === focusedId,
  );

  if (direct >= 0) {
    if (node.dir === dir) {
      const insertAt = before ? direct : direct + 1;
      const children = [
        ...node.children.slice(0, insertAt),
        leaf(newSessionId),
        ...node.children.slice(insertAt),
      ];
      return { ...node, children, sizes: equalSizes(children.length) };
    }
    return {
      ...node,
      children: node.children.map((child, i) =>
        i === direct
          ? {
              type: "split",
              id: crypto.randomUUID(),
              dir,
              children: before
                ? [leaf(newSessionId), child]
                : [child, leaf(newSessionId)],
              sizes: [0.5, 0.5],
            }
          : child,
      ),
    };
  }

  return {
    ...node,
    children: node.children.map((child) =>
      splitPaneRelative(child, focusedId, dir, newSessionId, before),
    ),
  };
}

/** Swap one leaf id for another, keeping the split tree intact. */
export function replaceLeafId(
  node: LayoutNode,
  fromId: string,
  toId: string,
): LayoutNode {
  if (fromId === toId) return node;
  if (node.type === "leaf") {
    return node.id === fromId ? leaf(toId) : node;
  }
  return {
    ...node,
    children: node.children.map((child) => replaceLeafId(child, fromId, toId)),
  };
}

/** Drop a leaf. Parent splits collapse to the remaining child. */
export function removePane(
  node: LayoutNode,
  sessionId: string,
): LayoutNode | null {
  if (node.type === "leaf") return node.id === sessionId ? null : node;

  const kept: { child: LayoutNode; size: number }[] = [];
  for (let i = 0; i < node.children.length; i++) {
    const child = removePane(node.children[i], sessionId);
    if (child) kept.push({ child, size: node.sizes[i] ?? 0 });
  }
  if (kept.length === 0) return null;
  if (kept.length === 1) return kept[0].child;
  return {
    ...node,
    children: kept.map((item) => item.child),
    sizes: normalize(kept.map((item) => item.size)),
  };
}

/**
 * Close one pane in a tab. Remaining chats, files, and terminals stay;
 * returns null only when this was the last leaf.
 */
export function closeLeaf(
  tab: WorkspaceTab,
  leafId: string,
): WorkspaceTab | null {
  const nextLayout = removePane(tab.layout, leafId);
  if (!nextLayout) return null;
  const nextFocus =
    tab.focusedId === leafId
      ? (siblingLeafId(tab.layout, leafId) ?? firstLeafId(nextLayout))
      : tab.focusedId;
  return { ...tab, layout: nextLayout, focusedId: nextFocus };
}

/** Close every pane of one surface kind. Returns null only when nothing remains. */
export function closeSurfacePanes(
  tab: WorkspaceTab,
  kind: SurfaceKind,
): WorkspaceTab | null {
  const remaining = surfacePanes(tab, kind).reduce<WorkspaceTab | null>(
    (acc, pane) => acc && closeLeaf(acc, pane.id),
    tab,
  );
  return remaining && withSurfacePanes(remaining, kind, []);
}

/** Move the sash between `index` and `index + 1` to `boundary` (0–1 of the group). */
export function setSplitRatio(
  node: LayoutNode,
  splitId: string,
  index: number,
  boundary: number,
): LayoutNode {
  if (node.type === "leaf") return node;
  if (node.id !== splitId) {
    return {
      ...node,
      children: node.children.map((child) =>
        setSplitRatio(child, splitId, index, boundary),
      ),
    };
  }
  if (index < 0 || index >= node.sizes.length - 1) return node;

  return { ...node, sizes: splitSizesAtBoundary(node.sizes, index, boundary) };
}

export function splitSizesAtBoundary(
  current: number[],
  index: number,
  boundary: number,
): number[] {
  if (index < 0 || index >= current.length - 1) return current;
  const sizes = [...current];
  const before = sizes.slice(0, index).reduce((sum, n) => sum + n, 0);
  const pair = sizes[index] + sizes[index + 1];
  const min = Math.min(MIN_SIZE, pair / 2);
  const first = Math.min(pair - min, Math.max(min, boundary - before));
  sizes[index] = first;
  sizes[index + 1] = pair - first;
  return sizes;
}

export function leafIds(node: LayoutNode): string[] {
  if (node.type === "leaf") return [node.id];
  return node.children.flatMap(leafIds);
}

/** Every session id visible in the given tab layouts. */
export function openSessionIds(tabs: readonly WorkspaceTab[]): Set<string> {
  const ids = new Set<string>();
  for (const tab of tabs) {
    for (const id of leafIds(tab.layout)) ids.add(id);
  }
  return ids;
}

export function firstLeafId(node: LayoutNode): string {
  return node.type === "leaf" ? node.id : firstLeafId(node.children[0]);
}

/** Session to focus after closing `sessionId` — a neighbor's first leaf. */
export function siblingLeafId(
  node: LayoutNode,
  sessionId: string,
): string | null {
  if (node.type === "leaf") return null;
  const index = node.children.findIndex(
    (child) => child.type === "leaf" && child.id === sessionId,
  );
  if (index >= 0) {
    const neighbor = node.children[index - 1] ?? node.children[index + 1];
    return neighbor ? firstLeafId(neighbor) : null;
  }
  for (const child of node.children) {
    const found = siblingLeafId(child, sessionId);
    if (found) return found;
  }
  return null;
}
