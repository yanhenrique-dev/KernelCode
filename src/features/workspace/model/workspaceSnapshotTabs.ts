import {
  clampDockSize,
  isDockSide,
  type ProjectTerminalDock,
} from "../../projects/model/projectTerminal";
import { normalizeProjectPath } from "../../projects/model/recents";
import {
  isTerminalTab,
  leafIds,
  type EditorPane,
  type FilePaneTab,
  type LayoutNode,
  type WorkspaceTab,
} from "./layout";
import { sanitizeFile } from "./workspaceSnapshotFiles";

export function sanitizeTab(raw: unknown): WorkspaceTab | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== "string" || !value.id) return null;
  const layout = sanitizeLayout(value.layout);
  if (!layout) return null;
  const editorResult = sanitizePanes(value.editorPanes);
  const terminalResult = sanitizePanes(value.terminalPanes);
  const invalidPaneIds = new Set([
    ...editorResult.invalidIds,
    ...terminalResult.invalidIds,
  ]);
  const leaves = leafIds(layout);
  const leafSet = new Set(leaves);
  if (leaves.some((id) => invalidPaneIds.has(id))) return null;
  // A snapshot can name a pane that was closed before it was written. Keeping
  // it makes the next open split against a leaf that no longer exists, so the
  // file opens invisibly; only panes the layout still has survive.
  const editorPanes = editorResult.panes.filter((pane) => leafSet.has(pane.id));
  const terminalPanes = terminalResult.panes.filter((pane) =>
    leafSet.has(pane.id),
  );
  const focusedId =
    typeof value.focusedId === "string" && leafSet.has(value.focusedId)
      ? value.focusedId
      : leaves[0];
  if (!focusedId) return null;
  return {
    kind: "session",
    id: value.id,
    layout,
    focusedId,
    editorPanes,
    terminalPanes,
    ...(value.diffOpen === true ? { diffOpen: true } : {}),
    ...(value.diffFocused === true ? { diffFocused: true } : {}),
    ...(typeof value.groupId === "string" && value.groupId
      ? { groupId: value.groupId }
      : {}),
  };
}

function sanitizeLayout(raw: unknown): LayoutNode | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (value.type === "leaf") {
    return typeof value.id === "string" && value.id
      ? { type: "leaf", id: value.id }
      : null;
  }
  if (value.type !== "split" || typeof value.id !== "string" || !value.id) {
    return null;
  }
  const dir =
    value.dir === "down" ? "down" : value.dir === "right" ? "right" : null;
  if (!dir || !Array.isArray(value.children) || value.children.length < 2) {
    return null;
  }
  const children = value.children
    .map(sanitizeLayout)
    .filter((node): node is LayoutNode => node != null);
  if (children.length < 2) return null;
  // A layout stores ratios. An older or corrupt snapshot may carry absolute
  // weights, a zero pane or a negative value, so only positive finite numbers
  // are kept and the result is normalized against its own total.
  const sizes = Array.isArray(value.sizes)
    ? value.sizes.filter(
        (size): size is number =>
          typeof size === "number" && Number.isFinite(size) && size > 0,
      )
    : [];
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const normalized =
    sizes.length === children.length && total > 0
      ? sizes.map((size) => size / total)
      : children.map(() => 1 / children.length);
  return { type: "split", id: value.id, dir, children, sizes: normalized };
}

function sanitizePanes(raw: unknown): {
  panes: EditorPane[];
  invalidIds: string[];
} {
  if (!Array.isArray(raw)) return { panes: [], invalidIds: [] };
  const panes: EditorPane[] = [];
  const invalidIds: string[] = [];
  for (const entry of raw) {
    const pane = sanitizePane(entry);
    if (pane) {
      panes.push(pane);
      continue;
    }
    if (!entry || typeof entry !== "object") continue;
    const id = (entry as Record<string, unknown>).id;
    if (typeof id === "string" && id) invalidIds.push(id);
  }
  return { panes, invalidIds };
}

function sanitizePane(raw: unknown): EditorPane | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== "string" || !value.id) return null;
  if (!Array.isArray(value.files)) return null;
  const files = value.files
    .map(sanitizeFile)
    .filter((file): file is FilePaneTab => file != null);
  if (files.length === 0) return null;
  const activeFileId =
    typeof value.activeFileId === "string" &&
    files.some((file) => file.id === value.activeFileId)
      ? value.activeFileId
      : files[0].id;
  return { id: value.id, files, activeFileId };
}

export function sanitizeProjectTerminal(
  raw: unknown,
): ProjectTerminalDock | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.projectPath !== "string" || !value.projectPath.trim()) {
    return null;
  }
  if (!isDockSide(value.side)) return null;
  const pane = sanitizePane(value.pane);
  if (!pane) return null;
  const files = pane.files.filter(isTerminalTab);
  if (files.length === 0) return null;
  const activeFileId = files.some((file) => file.id === pane.activeFileId)
    ? pane.activeFileId
    : files[0].id;
  return {
    projectPath: normalizeProjectPath(value.projectPath),
    pane: { ...pane, files, activeFileId },
    side: value.side,
    size: clampDockSize(value.side, Number(value.size)),
    open: value.open !== false,
  };
}
