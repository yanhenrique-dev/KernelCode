import { EditorView } from "@codemirror/view";

export const findTheme = EditorView.theme(
  {
    "&": {
      position: "relative",
    },
    ".cm-panels.cm-panels-top": {
      position: "sticky",
      top: "0",
      right: "0",
      left: "0",
      width: "100%",
      minWidth: "0",
      maxWidth: "none",
      flexShrink: "0",
      zIndex: "40",
      backgroundColor: "transparent",
      border: "0",
      borderBottom: "1px solid var(--color-stroke)",
      pointerEvents: "auto",
    },
    ".cm-panel.cm-find": {
      display: "flex",
      alignItems: "stretch",
      gap: "4px",
      boxSizing: "border-box",
      width: "100%",
      padding: "4px 8px",
      border: "0",
      backgroundColor: "transparent",
      color: "var(--color-content)",
    },
    ".cm-find-expand, .cm-find-step, .cm-find-close, .cm-find-toggle, .cm-find-text":
      {
        display: "grid",
        placeItems: "center",
        margin: "0",
        padding: "0",
        border: "0",
        borderRadius: "6px",
        background: "transparent",
        color: "color-mix(in srgb, var(--color-content) 62%, transparent)",
        cursor: "pointer",
      },
    ".cm-find-expand:hover, .cm-find-step:hover, .cm-find-close:hover, .cm-find-toggle:hover, .cm-find-text:hover":
      {
        backgroundColor:
          "color-mix(in srgb, var(--color-content) 10%, transparent)",
        color: "var(--color-content)",
      },
    ".cm-find-expand": {
      width: "20px",
      alignSelf: "stretch",
    },
    ".cm-find-expand svg": {
      transition: "transform 0.12s ease",
    },
    ".cm-find.is-replace .cm-find-expand svg": {
      transform: "rotate(90deg)",
    },
    ".cm-find-fields": {
      display: "flex",
      flex: "1",
      flexDirection: "column",
      gap: "4px",
      minWidth: "0",
    },
    ".cm-find-row": {
      display: "flex",
      alignItems: "center",
      gap: "4px",
      minWidth: "0",
    },
    ".cm-find-replace-row": {
      display: "none",
    },
    ".cm-find.is-replace .cm-find-replace-row": {
      display: "flex",
    },
    ".cm-find-query": {
      display: "flex",
      alignItems: "center",
      boxSizing: "border-box",
      minWidth: "0",
      flex: "1 1 240px",
      height: "26px",
      padding: "0 8px",
      border:
        "1px solid color-mix(in srgb, var(--color-content) 12%, transparent)",
      borderRadius: "6px",
      backgroundColor:
        "color-mix(in srgb, var(--color-content) 6%, transparent)",
    },
    ".cm-find.is-empty .cm-find-search, .cm-find.is-invalid .cm-find-search": {
      borderColor: "color-mix(in srgb, #f87171 55%, transparent)",
    },
    ".cm-find input": {
      minWidth: "0",
      flex: "1",
      height: "24px",
      margin: "0",
      padding: "0",
      border: "0",
      outline: "none",
      background: "transparent",
      color: "var(--color-content)",
      fontFamily: "var(--font-mono)",
      fontSize: "12px",
      userSelect: "text",
    },
    // The input clears the native outline; keep an equally visible keyboard
    // indicator on the field itself (the surrounding query box is not focused).
    ".cm-find input:focus-visible": {
      outline: "1px solid var(--color-accent)",
      outlineOffset: "-1px",
    },
    ".cm-find-count": {
      boxSizing: "border-box",
      width: "13ch",
      flex: "none",
      paddingLeft: "8px",
      overflow: "hidden",
      color: "color-mix(in srgb, var(--color-content) 45%, transparent)",
      fontFamily: "var(--font-mono)",
      fontSize: "11px",
      fontVariantNumeric: "tabular-nums",
      textAlign: "right",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    ".cm-find-count[data-state=empty], .cm-find-count[data-state=invalid]": {
      color: "#f87171",
    },
    ".cm-find-toggles, .cm-find-nav, .cm-find-replace-actions": {
      display: "flex",
      alignItems: "center",
      gap: "2px",
    },
    ".cm-find-toggle": {
      width: "24px",
      height: "24px",
      fontFamily: "var(--font-mono)",
      fontSize: "11px",
      fontWeight: "600",
    },
    ".cm-find-toggle.is-active": {
      backgroundColor:
        "color-mix(in srgb, var(--color-accent) 28%, transparent)",
      color: "var(--color-content)",
    },
    ".cm-find-step, .cm-find-close": {
      width: "24px",
      height: "24px",
    },
    ".cm-find-text": {
      height: "24px",
      padding: "0 8px",
      fontSize: "11px",
    },
    ".cm-searchMatch": {
      backgroundColor: "color-mix(in srgb, #e2c08d 46%, transparent)",
    },
    ".cm-searchMatch-selected": {
      backgroundColor:
        "color-mix(in srgb, var(--color-accent) 52%, transparent)",
    },
    ".cm-selectionMatch": {
      backgroundColor:
        "color-mix(in srgb, var(--color-content) 14%, transparent)",
    },
  },
  { dark: true },
);
