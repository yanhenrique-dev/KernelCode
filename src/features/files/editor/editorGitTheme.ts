import { EditorView } from "@codemirror/view";
import { EDITOR_LINE_HEIGHT_PX } from "./editorMetrics";

export const gitTheme = EditorView.theme({
  "&": {
    position: "relative",
  },
  ".cm-gitGutter": {
    width: "16px",
    padding: "0",
    minWidth: "16px",
    overflow: "visible",
  },
  ".cm-gitGutter .cm-gutterElement": {
    display: "flex",
    justifyContent: "flex-end",
    padding: "0",
  },
  // The +/- glyph keeps added and removed lines distinguishable without
  // relying on color; the row tints carry the color.
  ".cm-gitMarker": {
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    fontFamily: "var(--font-mono)",
    fontSize: "11px",
    fontWeight: "600",
    lineHeight: `${EDITOR_LINE_HEIGHT_PX}px`,
    textAlign: "center",
  },
  ".cm-gitAdd": {
    color: "var(--color-diff-add-fg)",
  },
  ".cm-gitDel": {
    color: "var(--color-diff-del-fg)",
  },
  // Line-number and fold cells take the stronger gutter tint; the glyph lane
  // matches the row so the marker reads as part of the line.
  ".cm-gutterElement.cm-gitAddRow": {
    backgroundColor: "var(--color-diff-add-gutter)",
    color: "var(--color-diff-add-fg)",
  },
  ".cm-gutterElement.cm-gitDelRow": {
    backgroundColor: "var(--color-diff-del-gutter)",
    color: "var(--color-diff-del-fg)",
  },
  // Diff tabs size the number column to its digits so the number sits close
  // to its +/- glyph. 5px is the horizontal padding below.
  ".cm-gutters .cm-lineNumbers .cm-gutterElement": {
    minWidth: "0",
    padding: "0 3px 0 2px",
  },
  ".cm-lineNumbers": {
    minWidth: "calc(var(--cm-git-old-digits, 0) * 1ch + 5px)",
  },
  ".cm-gitGutter .cm-gutterElement.cm-gitAddRow": {
    backgroundColor: "var(--color-diff-add-bg)",
  },
  ".cm-gitGutter .cm-gutterElement.cm-gitDelRow": {
    backgroundColor: "var(--color-diff-del-bg)",
  },
  ".cm-gitInsertedLine": {
    backgroundColor: "var(--color-diff-add-bg)",
  },
  ".cm-gitDeletedLine": {
    padding: "0 12px 0 6px",
    backgroundColor: "var(--color-diff-del-bg)",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
  ".cm-gitOverview": {
    position: "absolute",
    top: "0",
    right: "0",
    bottom: "0",
    zIndex: "13",
    width: "var(--editor-scrollbar-width, 18px)",
    pointerEvents: "none",
  },
  ".cm-gitOverviewTick": {
    position: "absolute",
    left: "3px",
    right: "2px",
    boxSizing: "border-box",
    borderRadius: "1px",
    pointerEvents: "auto",
  },
  ".cm-gitOverview-add": {
    backgroundColor: "var(--color-diff-add)",
  },
  ".cm-gitOverview-del": {
    backgroundColor: "var(--color-diff-del)",
  },
  ".cm-gitOverview-mod": {
    display: "flex",
    flexDirection: "row",
    background:
      "linear-gradient(to right, var(--color-diff-del) 0 50%, var(--color-diff-add) 50% 100%)",
  },
  ".cm-gitHunkBar": {
    position: "absolute",
    zIndex: "24",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    userSelect: "none",
    borderRadius: "4px",
    color: "var(--color-content)",
    background:
      "color-mix(in srgb, var(--color-background-base) 92%, transparent)",
    boxShadow:
      "0 0 0 1px color-mix(in srgb, var(--color-content) 14%, transparent), 0 6px 16px color-mix(in srgb, #000 22%, transparent)",
  },
  ".cm-gitHunkBtn": {
    display: "grid",
    placeItems: "center",
    width: "18px",
    height: "18px",
    padding: "0",
    border: "none",
    color: "inherit",
    background: "transparent",
    cursor: "pointer",
  },
  ".cm-gitHunkBtn:hover": {
    backgroundColor:
      "color-mix(in srgb, var(--color-content) 12%, transparent)",
  },
  ".cm-gitHunkBtn:focus-visible": {
    outline: "1px solid var(--color-accent)",
    outlineOffset: "-1px",
  },
});

export const UNDO_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>';

export const PLUS_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>';

export const COMMENT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/><path d="M12 8v6"/><path d="M9 11h6"/></svg>';
