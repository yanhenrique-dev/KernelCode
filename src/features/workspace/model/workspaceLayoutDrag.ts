/** Drop-edge placement and reordering of leaves in a split tree. */
import type { LayoutNode, SplitDir } from "./workspaceLayoutTypes";
import { leaf, leafIds, normalize } from "./workspaceLayoutTree";

export type PanePlace = "before" | "after";
export type PaneEdge = "left" | "right" | "top" | "bottom";

type SplitNode = Extract<LayoutNode, { type: "split" }>;

export function paneEdgeFromPoint(
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
): PaneEdge {
  const nx = rect.width <= 0 ? 0 : (x - rect.left) / rect.width - 0.5;
  const ny = rect.height <= 0 ? 0 : (y - rect.top) / rect.height - 0.5;
  if (Math.abs(nx) > Math.abs(ny)) return nx < 0 ? "left" : "right";
  return ny < 0 ? "top" : "bottom";
}

function edgeSplit(edge: PaneEdge): { dir: SplitDir; place: PanePlace } {
  if (edge === "left") return { dir: "right", place: "before" };
  if (edge === "right") return { dir: "right", place: "after" };
  if (edge === "top") return { dir: "down", place: "before" };
  return { dir: "down", place: "after" };
}

function leafParent(
  node: LayoutNode,
  leafId: string,
): { parentId: string; index: number; dir: SplitDir } | null {
  if (node.type === "leaf") return null;
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (child.type === "leaf" && child.id === leafId) {
      return { parentId: node.id, index: i, dir: node.dir };
    }
    const found = leafParent(child, leafId);
    if (found) return found;
  }
  return null;
}

function reorderChild(
  split: SplitNode,
  fromIndex: number,
  toIndex: number,
  place: PanePlace,
): SplitNode {
  const n = split.children.length;
  if (fromIndex < 0 || fromIndex >= n || toIndex < 0 || toIndex >= n) {
    return split;
  }
  let insertAt = place === "after" ? toIndex + 1 : toIndex;
  insertAt = Math.max(0, Math.min(n, insertAt));
  if (fromIndex < insertAt) insertAt -= 1;
  if (fromIndex === insertAt) return split;
  const children = [...split.children];
  const sizes = [...split.sizes];
  const [child] = children.splice(fromIndex, 1);
  const [size] = sizes.splice(fromIndex, 1);
  children.splice(insertAt, 0, child);
  sizes.splice(insertAt, 0, size);
  return { ...split, children, sizes };
}

function reorderInSplit(
  node: LayoutNode,
  splitId: string,
  fromIndex: number,
  toIndex: number,
  place: PanePlace,
): LayoutNode {
  if (node.type === "leaf") return node;
  if (node.id === splitId) return reorderChild(node, fromIndex, toIndex, place);
  return {
    ...node,
    children: node.children.map((child) =>
      reorderInSplit(child, splitId, fromIndex, toIndex, place),
    ),
  };
}

function extractLeaf(
  node: LayoutNode,
  leafId: string,
): {
  tree: LayoutNode | null;
  leaf: Extract<LayoutNode, { type: "leaf" }>;
} | null {
  if (node.type === "leaf") {
    return node.id === leafId ? { tree: null, leaf: node } : null;
  }

  const children: LayoutNode[] = [];
  const sizes: number[] = [];
  let leaf: Extract<LayoutNode, { type: "leaf" }> | null = null;

  for (let i = 0; i < node.children.length; i++) {
    const extracted = extractLeaf(node.children[i], leafId);
    if (!extracted) {
      children.push(node.children[i]);
      sizes.push(node.sizes[i] ?? 0);
      continue;
    }
    leaf = extracted.leaf;
    if (extracted.tree) {
      children.push(extracted.tree);
      sizes.push(node.sizes[i] ?? 0);
    }
  }

  if (!leaf) return null;
  if (children.length === 0) return { tree: null, leaf };
  if (children.length === 1) return { tree: children[0], leaf };
  return {
    tree: { ...node, children, sizes: normalize(sizes) },
    leaf,
  };
}

function insertBeside(
  node: LayoutNode,
  targetId: string,
  incoming: LayoutNode,
  place: PanePlace,
): LayoutNode {
  if (node.type === "leaf") return node;

  const index = node.children.findIndex(
    (child) => child.type === "leaf" && child.id === targetId,
  );
  if (index >= 0) {
    const insertAt = place === "before" ? index : index + 1;
    const children = [...node.children];
    const sizes = [...node.sizes];
    const share = (sizes[index] ?? 0) / 2;
    sizes[index] = share;
    children.splice(insertAt, 0, incoming);
    sizes.splice(insertAt, 0, share);
    return { ...node, children, sizes };
  }

  return {
    ...node,
    children: node.children.map((child) =>
      insertBeside(child, targetId, incoming, place),
    ),
  };
}

function wrapBeside(
  node: LayoutNode,
  targetId: string,
  incoming: LayoutNode,
  dir: SplitDir,
  place: PanePlace,
): LayoutNode {
  if (node.type === "leaf") {
    if (node.id !== targetId) return node;
    return {
      type: "split",
      id: crypto.randomUUID(),
      dir,
      children: place === "before" ? [incoming, node] : [node, incoming],
      sizes: [0.5, 0.5],
    };
  }
  return {
    ...node,
    children: node.children.map((child) =>
      wrapBeside(child, targetId, incoming, dir, place),
    ),
  };
}

/**
 * Drag a leaf onto another pane's edge. Same-axis siblings keep their
 * sizes and only swap order; a perpendicular edge nests a new split
 * around the target; dropping onto a pane in another group of the
 * same axis relocates the leaf there.
 */
export function movePane(
  node: LayoutNode,
  fromId: string,
  toId: string,
  edge: PaneEdge,
): LayoutNode {
  if (fromId === toId) return node;
  const fromAt = leafParent(node, fromId);
  const toAt = leafParent(node, toId);
  if (!fromAt || !toAt) return node;

  const { dir, place } = edgeSplit(edge);
  if (toAt.dir === dir && fromAt.parentId === toAt.parentId) {
    return reorderInSplit(
      node,
      fromAt.parentId,
      fromAt.index,
      toAt.index,
      place,
    );
  }

  const extracted = extractLeaf(node, fromId);
  if (!extracted?.tree) return node;
  if (!leafIds(extracted.tree).includes(toId)) return node;
  const targetAt = leafParent(extracted.tree, toId);
  if (targetAt?.dir === dir) {
    return insertBeside(extracted.tree, toId, extracted.leaf, place);
  }
  return wrapBeside(extracted.tree, toId, extracted.leaf, dir, place);
}

/**
 * Open `sessionId` on `toId`'s edge, or move it there when it is
 * already a leaf in this tree.
 */
export function placePane(
  node: LayoutNode,
  sessionId: string,
  toId: string,
  edge: PaneEdge,
): LayoutNode {
  if (sessionId === toId) return node;
  const ids = leafIds(node);
  if (!ids.includes(toId)) return node;
  if (ids.includes(sessionId)) return movePane(node, sessionId, toId, edge);

  return placeLayout(node, leaf(sessionId), toId, edge);
}

/** Place an intact layout tree beside one pane in another layout. */
export function placeLayout(
  node: LayoutNode,
  incoming: LayoutNode,
  toId: string,
  edge: PaneEdge,
): LayoutNode {
  if (!leafIds(node).includes(toId)) return node;

  const { dir, place } = edgeSplit(edge);
  const targetAt = leafParent(node, toId);
  if (targetAt?.dir === dir) {
    return insertBeside(node, toId, incoming, place);
  }
  return wrapBeside(node, toId, incoming, dir, place);
}

/** Replace one pane with an intact layout tree. */
export function replacePaneWithLayout(
  node: LayoutNode,
  targetId: string,
  incoming: LayoutNode,
): LayoutNode {
  if (node.type === "leaf") return node.id === targetId ? incoming : node;
  return {
    ...node,
    children: node.children.map((child) =>
      replacePaneWithLayout(child, targetId, incoming),
    ),
  };
}
