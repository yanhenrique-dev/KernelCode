/**
 * happy-dom reports a selection change whenever the Range object behind the
 * selection is replaced, even when the caret did not move, and it dispatches
 * `selectionchange` synchronously from inside the call that moved it. A
 * browser fires that event once per task and only when the position really
 * changed.
 *
 * CodeMirror collapses the DOM selection while it updates its view, so the
 * synchronous event re-entered its own update cycle: every editor test failed
 * with "Calls to EditorView.update are not allowed while an update is in
 * progress", and deferring the event alone turned that into a loop.
 *
 * Report the event the way a browser does, but only for the events happy-dom
 * raises itself: an event a test dispatches by hand stays synchronous, so the
 * components that listen for it keep their current behaviour.
 */
export function deferSelectionChange(): void {
  const view = globalThis as {
    document?: Document;
    window?: Window & { getSelection?: () => Selection | null };
  };
  const doc = view.document;
  if (!doc) return;
  const proto = Object.getPrototypeOf(doc) as {
    dispatchEvent?: (event: Event) => boolean;
    __kernelcodeSelectionBridge?: boolean;
  };
  if (!proto || typeof proto.dispatchEvent !== "function") return;
  if (proto.__kernelcodeSelectionBridge) return;

  // The selection methods are the only path happy-dom takes to raise the
  // event on its own.
  const selection = view.window?.getSelection?.();
  const selectionProto = selection
    ? (Object.getPrototypeOf(selection) as Record<string, unknown>)
    : null;
  // happy-dom raises `selectionchange` from every method that replaces the
  // range. Aliases delegate to another method on this list, so the guard is a
  // depth counter rather than a boolean that an inner call would clear.
  let internalDepth = 0;
  if (selectionProto) {
    for (const name of [
      "addRange",
      "collapse",
      "collapseToEnd",
      "collapseToStart",
      "empty",
      "extend",
      "removeAllRanges",
      "removeRange",
      "selectAllChildren",
      "setBaseAndExtent",
      "setPosition",
    ]) {
      const original = selectionProto[name];
      if (typeof original !== "function") continue;
      selectionProto[name] = function (this: Selection, ...args: unknown[]) {
        internalDepth += 1;
        try {
          return (original as (...rest: unknown[]) => unknown).apply(
            this,
            args,
          );
        } finally {
          internalDepth -= 1;
        }
      };
    }
  }

  // nodeName alone collides when the caret moves between two different text
  // nodes at the same offset. Give each node a stable id so a real move is
  // never mistaken for the duplicate event the browser would not report.
  const nodeIds = new WeakMap<Node, number>();
  let nextNodeId = 0;
  const nodeKey = (node: Node | null): string => {
    if (!node) return "";
    let id = nodeIds.get(node);
    if (id === undefined) {
      nextNodeId += 1;
      id = nextNodeId;
      nodeIds.set(node, id);
    }
    return String(id);
  };

  const selectionKey = (): string => {
    const current = view.window?.getSelection?.();
    if (!current) return "";
    return [
      current.anchorOffset,
      current.focusOffset,
      nodeKey(current.anchorNode),
      nodeKey(current.focusNode),
    ].join(":");
  };

  const original = proto.dispatchEvent;
  let lastKey = "";
  let pending = false;
  proto.dispatchEvent = function (this: Document, event: Event): boolean {
    if (event?.type === "selectionchange" && internalDepth > 0) {
      const key = selectionKey();
      // The caret did not move: a browser would not report it.
      if (key && key === lastKey) return true;
      lastKey = key;
      if (pending) return true;
      pending = true;
      queueMicrotask(() => {
        pending = false;
        original.call(this, event);
      });
      return true;
    }
    return original.call(this, event);
  };
  proto.__kernelcodeSelectionBridge = true;
}

deferSelectionChange();
