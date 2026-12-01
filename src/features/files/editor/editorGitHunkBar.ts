import type { Chunk } from "@codemirror/merge";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import type { UnifiedLine } from "../../source-control/model/unifiedDiff";
import { revertChunkAt, stageChunkAt } from "./editorGitActions";
import {
  chunksField,
  gitCommentFacet,
  gitStageFacet,
  originalField,
  widgetPos,
} from "./editorGitCore";
import { tr } from "./editorGitLocale";
import { COMMENT_SVG, PLUS_SVG, UNDO_SVG } from "./editorGitTheme";

export const gitHunkActions = ViewPlugin.fromClass(
  class {
    readonly bar: HTMLDivElement;
    readonly commentButton: HTMLButtonElement;
    readonly revertButton: HTMLButtonElement;
    readonly stageButton: HTMLButtonElement;
    hover = -1;
    commentLine: UnifiedLine | null = null;
    busy = false;

    constructor(readonly view: EditorView) {
      this.bar = document.createElement("div");
      this.bar.className = "cm-gitHunkBar";
      this.bar.hidden = true;
      this.commentButton = hunkButton(
        tr("editor.git.comment_line"),
        COMMENT_SVG,
      );
      this.revertButton = hunkButton(tr("editor.git.revert_change"), UNDO_SVG);
      this.stageButton = hunkButton(tr("editor.git.stage_change"), PLUS_SVG);
      this.bar.append(this.commentButton, this.revertButton, this.stageButton);
      this.commentButton.addEventListener("mousedown", (event) => {
        this.onAction(event, "comment");
      });
      this.revertButton.addEventListener("mousedown", (event) => {
        this.onAction(event, "revert");
      });
      this.stageButton.addEventListener("mousedown", (event) => {
        this.onAction(event, "stage");
      });
      this.stageButton.hidden = view.state.facet(gitStageFacet) == null;
      this.commentButton.hidden = view.state.facet(gitCommentFacet) == null;
      view.dom.appendChild(this.bar);
      view.dom.addEventListener("mousemove", this.onMove);
      view.dom.addEventListener("mouseleave", this.onLeave);
      view.scrollDOM.addEventListener("scroll", this.onScroll, {
        passive: true,
      });
    }

    update(update: ViewUpdate) {
      if (
        update.state.field(chunksField) !== update.startState.field(chunksField)
      ) {
        this.hover = -1;
        this.commentLine = null;
      }
      if (
        update.docChanged ||
        update.geometryChanged ||
        update.viewportChanged ||
        update.state.field(chunksField) !== update.startState.field(chunksField)
      ) {
        this.sync();
      }
      this.stageButton.hidden = update.state.facet(gitStageFacet) == null;
      this.commentButton.hidden = update.state.facet(gitCommentFacet) == null;
    }

    destroy() {
      this.view.dom.removeEventListener("mousemove", this.onMove);
      this.view.dom.removeEventListener("mouseleave", this.onLeave);
      this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
      this.bar.remove();
    }

    onMove = (event: MouseEvent) => {
      if (this.busy) return;
      if (event.target instanceof Node && this.bar.contains(event.target)) {
        this.sync();
        return;
      }
      const index = hunkIndexAt(this.view, event.clientY);
      if (index !== this.hover) this.hover = index;
      const chunk = this.view.state.field(chunksField)[index];
      this.commentLine = chunk ? commentLineAt(this.view, chunk, event) : null;
      this.sync();
    };

    onLeave = (event: MouseEvent) => {
      if (
        event.relatedTarget instanceof Node &&
        this.bar.contains(event.relatedTarget)
      ) {
        return;
      }
      this.hover = -1;
      this.commentLine = null;
      this.sync();
    };

    onScroll = () => {
      this.sync();
    };

    onAction(event: MouseEvent, action: "comment" | "revert" | "stage") {
      event.preventDefault();
      event.stopPropagation();
      const chunk = this.view.state.field(chunksField)[this.hover];
      if (!chunk || this.busy) return;
      if (action === "comment") {
        const onComment = this.view.state.facet(gitCommentFacet);
        if (!onComment || !this.commentLine) return;
        onComment({
          line: this.commentLine,
          anchor: this.commentButton.getBoundingClientRect(),
        });
        return;
      }
      const pos = widgetPos(this.view.state.doc, chunk);
      if (action === "revert") {
        revertChunkAt(this.view, pos);
        return;
      }
      this.busy = true;
      void stageChunkAt(this.view, pos).finally(() => {
        this.busy = false;
        this.sync();
      });
    }

    sync() {
      const chunk = this.view.state.field(chunksField)[this.hover];
      if (!chunk) {
        this.bar.hidden = true;
        return;
      }
      const bounds = hunkScreenBounds(this.view, chunk);
      const gutter = this.view.dom.querySelector(".cm-gitGutter");
      if (!bounds || !gutter) {
        this.bar.hidden = true;
        return;
      }
      const scroller = this.view.scrollDOM.getBoundingClientRect();
      if (bounds.bottom < scroller.top || bounds.top > scroller.bottom) {
        this.bar.hidden = true;
        return;
      }
      const editor = this.view.dom.getBoundingClientRect();
      const gutterRect = gutter.getBoundingClientRect();
      this.bar.hidden = false;
      this.stageButton.hidden = this.view.state.facet(gitStageFacet) == null;
      this.commentButton.hidden =
        this.view.state.facet(gitCommentFacet) == null || !this.commentLine;
      const height = this.bar.offsetHeight;
      const width = this.bar.offsetWidth;
      const mid = (bounds.top + bounds.bottom) / 2;
      this.bar.style.top = `${mid - editor.top - height / 2}px`;
      this.bar.style.left = `${gutterRect.left - editor.left + (gutterRect.width - width) / 2}px`;
    }
  },
);

function hunkButton(label: string, svg: string) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cm-gitHunkBtn";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.innerHTML = svg;
  return button;
}

function hunkIndexAt(view: EditorView, clientY: number): number {
  const chunks = view.state.field(chunksField);
  for (let i = 0; i < chunks.length; i++) {
    const bounds = hunkScreenBounds(view, chunks[i]!);
    if (!bounds) continue;
    if (clientY >= bounds.top && clientY <= bounds.bottom) return i;
  }
  return -1;
}

function hunkScreenBounds(
  view: EditorView,
  chunk: Chunk,
): { top: number; bottom: number } | null {
  const doc = view.state.doc;
  const from = widgetPos(doc, chunk);
  const start = view.lineBlockAt(from);
  const top = start.top;
  let bottom = start.bottom;
  if (chunk.fromB !== chunk.toB) {
    const last = Math.max(from, Math.min(chunk.endB, doc.length) - 1);
    bottom = view.lineBlockAt(last).bottom;
  }
  const scroller = view.scrollDOM.getBoundingClientRect();
  return {
    top: scroller.top + top - view.scrollDOM.scrollTop,
    bottom: scroller.top + bottom - view.scrollDOM.scrollTop,
  };
}

function commentLineAt(
  view: EditorView,
  chunk: Chunk,
  event: MouseEvent,
): UnifiedLine | null {
  const original = view.state.field(originalField);
  const target = event.target instanceof Element ? event.target : null;
  const deleted = target?.closest<HTMLElement>(".cm-gitDeletedLine");
  if (deleted && view.dom.contains(deleted)) {
    const oldNumber = Number(deleted.dataset.oldLine);
    if (Number.isFinite(oldNumber)) {
      return {
        kind: "del",
        text:
          deleted.textContent === "\u00a0" ? "" : (deleted.textContent ?? ""),
        oldNumber,
        newNumber: null,
      };
    }
  }

  const doc = view.state.doc;
  if (chunk.fromB !== chunk.toB) {
    const content = view.contentDOM.getBoundingClientRect();
    const pos = view.posAtCoords(
      { x: content.left + 2, y: event.clientY },
      false,
    );
    if (pos != null) {
      const line = doc.lineAt(pos);
      const start = doc.lineAt(Math.min(chunk.fromB, doc.length)).number;
      const lastPos = Math.max(
        Math.min(chunk.fromB, doc.length),
        Math.min(chunk.endB, doc.length) - 1,
      );
      const end = doc.lineAt(lastPos).number;
      if (line.number >= start && line.number <= end) {
        return {
          kind: "add",
          text: line.text,
          oldNumber: null,
          newNumber: line.number,
        };
      }
    }
  }

  if (original && chunk.fromA !== chunk.toA) {
    const line = original.lineAt(Math.min(chunk.fromA, original.length));
    return {
      kind: "del",
      text: line.text,
      oldNumber: line.number,
      newNumber: null,
    };
  }
  return null;
}
