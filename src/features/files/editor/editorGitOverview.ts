import type { Chunk } from "@codemirror/merge";
import type { Text } from "@codemirror/state";
import {
  BlockType,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { chunksField, deletedLineTexts, originalField } from "./editorGitCore";
import { tr } from "./editorGitLocale";

export type OverviewTick = {
  kind: "add" | "del" | "mod";
  top: number;
  size: number;
  pos: number;
};

/**
 * Rendered extents of the document, so overview ticks land where wrapped
 * lines and removed-line widgets actually draw instead of at their line
 * number's share of the file.
 */
export type OverviewLayout = {
  /** Height the rail stands for: the editor's whole scroll range. */
  height: number;
  /**
   * The line block around `pos`, measured from the top of the scroll
   * content. `textTop` is where its own text starts, below any removed-line
   * widgets drawn above it.
   */
  lineBlockAt(pos: number): { top: number; bottom: number; textTop: number };
};

/** One unit per line, for callers without a rendered view. */
function lineCountLayout(doc: Text): OverviewLayout {
  return {
    height: Math.max(1, doc.lines),
    lineBlockAt(pos) {
      const top = doc.lineAt(pos).number - 1;
      return { top, bottom: top + 1, textTop: top };
    },
  };
}

export function navigableChunkPositions(
  doc: Text,
  chunks: readonly Chunk[],
  original: Text | null,
): number[] {
  return overviewTicks(doc, chunks, original).map((tick) => tick.pos);
}

export function overviewTicks(
  doc: Text,
  chunks: readonly Chunk[],
  original: Text | null,
  layout: OverviewLayout = lineCountLayout(doc),
): OverviewTick[] {
  const total = Math.max(1, layout.height);
  const ticks: OverviewTick[] = [];
  for (const chunk of chunks) {
    const insertion = chunk.fromB !== chunk.toB;
    const deletion = chunk.fromA !== chunk.toA;
    if (!insertion && !deletion) continue;
    const pos = Math.min(Math.max(0, chunk.fromB), doc.length);
    // The block's top includes the removed-line widgets drawn above it.
    const block = layout.lineBlockAt(pos);
    let bottom = block.bottom;
    if (insertion) {
      const endPos = Math.max(pos, Math.min(chunk.endB, doc.length) - 1);
      bottom = layout.lineBlockAt(doc.lineAt(endPos).from).bottom;
    } else if (block.textTop > block.top) {
      bottom = block.textTop;
    } else if (original) {
      // No widget extent to measure: count each removed line as one row.
      const lines = Math.max(1, deletedLineTexts(original, chunk).length);
      bottom = block.top + lines * (block.bottom - block.top);
    }
    ticks.push({
      kind: insertion && deletion ? "mod" : deletion ? "del" : "add",
      top: block.top / total,
      size: Math.max(0, bottom - block.top) / total,
      pos,
    });
  }
  return ticks;
}

/** The view's measured line blocks, in the scroller's content coordinates. */
function viewOverviewLayout(view: EditorView): OverviewLayout {
  const offset = documentOffset(view);
  const scroller = view.scrollDOM;
  return {
    // The scroll height, so ticks share the scrollbar thumb's scale.
    height: Math.max(
      scroller.scrollHeight,
      offset + view.contentHeight - view.documentPadding.top,
    ),
    lineBlockAt(pos) {
      const block = view.lineBlockAt(pos);
      const text = Array.isArray(block.type)
        ? block.type.find((part) => part.type === BlockType.Text)
        : undefined;
      return {
        top: offset + block.top,
        bottom: offset + block.bottom,
        textTop: offset + (text?.top ?? block.top),
      };
    },
  };
}

/** Where the document starts inside the scroll content, past its padding. */
function documentOffset(view: EditorView): number {
  const scroller = view.scrollDOM;
  return (
    view.documentTop - scroller.getBoundingClientRect().top + scroller.scrollTop
  );
}

function activeChunkIndex(view: EditorView, positions: number[]): number {
  if (positions.length === 0) return -1;
  const scrollTop = view.scrollDOM.scrollTop;
  const centerY = scrollTop + view.scrollDOM.clientHeight * 0.35;
  const block = view.lineBlockAtHeight(centerY);
  const pos = block.from;
  let index = 0;
  for (let i = 0; i < positions.length; i++) {
    if (positions[i] <= pos) index = i;
    else break;
  }
  return index;
}

type OverviewMeasure = { ticks: OverviewTick[]; height: number };

export const gitOverview = ViewPlugin.fromClass(
  class {
    readonly dom: HTMLDivElement;
    private stopDrag: (() => void) | null = null;

    constructor(readonly view: EditorView) {
      this.dom = document.createElement("div");
      this.dom.className = "cm-gitOverview";
      this.dom.title = tr("git.panel.title");
      this.dom.addEventListener("mousedown", (event) => {
        this.onMouseDown(event);
      });
      view.dom.appendChild(this.dom);
      view.requestMeasure(this.measure);
    }

    // Line heights are read in CodeMirror's measure phase, once wrapped
    // lines have been measured, and redrawn whenever they change.
    readonly measure = {
      key: this,
      read: (view: EditorView) => this.read(view),
      write: (measured: OverviewMeasure | null) => this.draw(measured),
    };

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.geometryChanged ||
        update.state.field(chunksField) !== update.startState.field(chunksField)
      ) {
        this.view.requestMeasure(this.measure);
      }
    }

    destroy() {
      // A drag can outlive the plugin instance; the window listeners are not
      // tied to the editor's DOM and would otherwise keep calling `jump`.
      this.stopDrag?.();
      this.dom.remove();
    }

    onMouseDown(event: MouseEvent) {
      if (event.button !== 0) return;
      event.preventDefault();
      // Ticks are drawn at least 3px tall, taller than a small change spans
      // on the rail, so a click on one goes to its change rather than to the
      // line under the pointer. Dragging on from there follows the pointer.
      const tick =
        event.target instanceof HTMLElement
          ? event.target.closest<HTMLElement>(".cm-gitOverviewTick")
          : null;
      if (tick?.dataset.pos != null) this.scrollTo(Number(tick.dataset.pos));
      else this.jump(event);
      const move = (next: MouseEvent) => this.jump(next);
      const stop = () => {
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", stop);
        this.stopDrag = null;
      };
      this.stopDrag = stop;
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", stop);
    }

    jump(event: MouseEvent) {
      const rect = this.dom.getBoundingClientRect();
      if (rect.height <= 0) return;
      const ratio = Math.min(
        1,
        Math.max(0, (event.clientY - rect.top) / rect.height),
      );
      // Same scale as the ticks, so clicking one lands on its change.
      const { height } = viewOverviewLayout(this.view);
      const block = this.view.lineBlockAtHeight(
        ratio * height - documentOffset(this.view),
      );
      this.scrollTo(block.from);
    }

    scrollTo(pos: number) {
      this.view.dispatch({
        effects: EditorView.scrollIntoView(pos, { y: "center" }),
      });
    }

    read(view: EditorView): OverviewMeasure | null {
      const { state } = view;
      const chunks = state.field(chunksField);
      if (chunks.length === 0) return null;
      return {
        ticks: overviewTicks(
          state.doc,
          chunks,
          state.field(originalField),
          viewOverviewLayout(view),
        ),
        height: Math.max(1, this.dom.clientHeight || view.dom.clientHeight),
      };
    }

    draw(measured: OverviewMeasure | null) {
      this.dom.replaceChildren();
      if (!measured) {
        this.dom.hidden = true;
        return;
      }
      this.dom.hidden = false;
      const { ticks, height } = measured;
      for (const tick of ticks) {
        const el = document.createElement("div");
        el.className = `cm-gitOverviewTick cm-gitOverview-${tick.kind}`;
        el.style.top = `${tick.top * 100}%`;
        el.style.height = `${Math.max(3, tick.size * height)}px`;
        el.dataset.pos = String(tick.pos);
        this.dom.appendChild(el);
      }
    }
  },
);

export function diffNavigablePositions(view: EditorView): number[] {
  const original = view.state.field(originalField);
  if (!original) return [];
  return navigableChunkPositions(
    view.state.doc,
    view.state.field(chunksField),
    original,
  );
}

export function diffActiveChunkIndex(
  view: EditorView,
  positions: number[],
): number {
  return activeChunkIndex(view, positions);
}

export function diffScrollToChunk(view: EditorView, pos: number): void {
  view.dispatch({
    effects: EditorView.scrollIntoView(pos, { y: "start", yMargin: 48 }),
    selection: { anchor: pos },
  });
  view.focus();
}

export function diffNavUpdateRelevant(update: ViewUpdate): boolean {
  return (
    update.docChanged ||
    update.geometryChanged ||
    update.state.field(chunksField) !== update.startState.field(chunksField)
  );
}
