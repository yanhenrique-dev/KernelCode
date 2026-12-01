import {
  RangeSet,
  RangeSetBuilder,
  StateField,
  type EditorState,
  type Extension,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  GutterMarker,
  WidgetType,
  gutter,
  gutterLineClass,
  gutterWidgetClass,
  lineNumberWidgetMarker,
  type DecorationSet,
} from "@codemirror/view";
import { EDITOR_LINE_HEIGHT_PX } from "./editorMetrics";
import {
  chunksField,
  deletedLineTexts,
  originalField,
  widgetPos,
} from "./editorGitCore";

const insertedLine = Decoration.line({ class: "cm-gitInsertedLine" });

class GitMarker extends GutterMarker {
  constructor(
    readonly kind: string,
    readonly glyph: string,
  ) {
    super();
  }

  eq(other: GitMarker) {
    return this.kind === other.kind && this.glyph === other.glyph;
  }

  toDOM() {
    const el = document.createElement("div");
    el.className = `cm-gitMarker ${this.kind}`;
    el.textContent = this.glyph;
    return el;
  }
}

const addMarker = new GitMarker("cm-gitAdd", "+");
// U+2212 minus, matching the removed-line mark in the other diff views.
const delMarker = new GitMarker("cm-gitDel", "−");

// Tints every gutter cell of a changed row, like the line-number lane in the
// unified diff view.
class GitRowClass extends GutterMarker {
  constructor(readonly elementClass: string) {
    super();
  }

  eq(other: GitRowClass) {
    return this.elementClass === other.elementClass;
  }
}

const addRow = new GitRowClass("cm-gitAddRow");
const delRow = new GitRowClass("cm-gitDelRow");

class OldLineNumber extends GutterMarker {
  constructor(readonly number: number) {
    super();
  }

  eq(other: OldLineNumber) {
    return this.number === other.number;
  }

  toDOM() {
    return document.createTextNode(String(this.number));
  }
}

// One widget per removed line so each gets its own gutter glyph, aligned
// even when the line wraps.
class DeletedLineWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly pos: number,
    readonly oldLine: number,
  ) {
    super();
  }

  eq(other: DeletedLineWidget) {
    return (
      this.pos === other.pos &&
      this.oldLine === other.oldLine &&
      this.text === other.text
    );
  }

  toDOM() {
    const line = document.createElement("div");
    line.className = "cm-gitDeletedLine";
    line.setAttribute("aria-hidden", "true");
    line.dataset.oldLine = String(this.oldLine);
    line.textContent = this.text || "\u00a0";
    return line;
  }

  get estimatedHeight() {
    return EDITOR_LINE_HEIGHT_PX;
  }

  ignoreEvent() {
    return true;
  }
}

type GitDecorations = {
  lines: DecorationSet;
  gutter: RangeSet<GutterMarker>;
  rows: RangeSet<GutterMarker>;
};

export const gitDecorations = StateField.define<GitDecorations>({
  create(state) {
    return buildDecorations(state);
  },
  update(value, tr) {
    if (
      tr.docChanged ||
      tr.state.field(chunksField) !== tr.startState.field(chunksField)
    ) {
      return buildDecorations(tr.state);
    }
    return value;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (value) => value.lines),
});

function buildDecorations(state: EditorState): GitDecorations {
  const original = state.field(originalField);
  const chunks = state.field(chunksField);
  if (!original || chunks.length === 0) {
    return {
      lines: Decoration.none,
      gutter: RangeSet.empty,
      rows: RangeSet.empty,
    };
  }

  const lineItems: { from: number; deco: Decoration }[] = [];
  const markItems: { from: number }[] = [];

  for (const chunk of chunks) {
    const insertion = chunk.fromB !== chunk.toB;
    const widgetAt = widgetPos(state.doc, chunk);
    const deleted =
      chunk.fromA !== chunk.toA ? deletedLineTexts(original, chunk) : [];
    if (deleted.length > 0) {
      const firstLine = original.lineAt(
        Math.min(chunk.fromA, original.length),
      ).number;
      for (const [index, text] of deleted.entries()) {
        lineItems.push({
          from: widgetAt,
          deco: Decoration.widget({
            widget: new DeletedLineWidget(text, widgetAt, firstLine + index),
            block: true,
            side: -1,
          }),
        });
      }
    }

    if (!insertion) continue;

    const start = Math.min(chunk.fromB, state.doc.length);
    const last = Math.max(start, Math.min(chunk.endB, state.doc.length) - 1);
    let line = state.doc.lineAt(start);
    while (line.from <= last) {
      lineItems.push({ from: line.from, deco: insertedLine });
      markItems.push({ from: line.from });
      if (line.number >= state.doc.lines) break;
      line = state.doc.line(line.number + 1);
    }
  }

  lineItems.sort(
    (a, b) => a.from - b.from || a.deco.startSide - b.deco.startSide,
  );
  markItems.sort((a, b) => a.from - b.from);

  const lines = new RangeSetBuilder<Decoration>();
  const marks = new RangeSetBuilder<GutterMarker>();
  const rows = new RangeSetBuilder<GutterMarker>();
  for (const item of lineItems) lines.add(item.from, item.from, item.deco);
  for (const item of markItems) {
    marks.add(item.from, item.from, addMarker);
    rows.add(item.from, item.from, addRow);
  }

  return { lines: lines.finish(), gutter: marks.finish(), rows: rows.finish() };
}

export const gitGutter = gutter({
  class: "cm-gitGutter",
  markers: (view) => view.state.field(gitDecorations).gutter,
  widgetMarker: (_view, widget) =>
    widget instanceof DeletedLineWidget ? delMarker : null,
  lineMarkerChange: (update) =>
    update.startState.field(chunksField) !== update.state.field(chunksField),
});

export const gitRows: Extension = [
  gutterLineClass.compute(
    [gitDecorations],
    (state) => state.field(gitDecorations).rows,
  ),
  gutterWidgetClass.of((_view, widget) =>
    widget instanceof DeletedLineWidget ? delRow : null,
  ),
  // Removed lines show their old number, as in the unified diff view.
  lineNumberWidgetMarker.of((_view, widget) =>
    widget instanceof DeletedLineWidget
      ? new OldLineNumber(widget.oldLine)
      : null,
  ),
  // The number gutter only sizes for the current document; reserve room for
  // old numbers too so it doesn't clip them or shift while scrolling.
  EditorView.editorAttributes.compute(
    [originalField],
    (state): Record<string, string> => {
      const original = state.field(originalField);
      return original
        ? { style: `--cm-git-old-digits: ${String(original.lines).length}` }
        : {};
    },
  ),
];
