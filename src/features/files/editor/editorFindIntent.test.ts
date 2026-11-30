// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { editorFindIntent } from "./editorFindIntent";

function key(
  init: KeyboardEventInit,
  target: EventTarget = document.body,
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

function editor() {
  const element = document.createElement("div");
  element.className = "cm-editor";
  element.innerHTML = '<div class="cm-content"></div>';
  document.body.append(element);
  return element;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("editorFindIntent", () => {
  it("leaves the browser find alone when no editor is visible", () => {
    expect(editorFindIntent(key({ key: "f", ctrlKey: true }))).toBeNull();
  });

  it("opens find and replace in a visible editor", () => {
    editor();
    expect(editorFindIntent(key({ key: "f", ctrlKey: true }))).toBe("find");
    expect(
      editorFindIntent(key({ key: "f", ctrlKey: true, altKey: true })),
    ).toBe("replace");
  });

  it("steps through matches with F3 and Ctrl+G", () => {
    editor();
    expect(editorFindIntent(key({ key: "F3" }))).toBe("next");
    expect(editorFindIntent(key({ key: "F3", shiftKey: true }))).toBe(
      "previous",
    );
    expect(editorFindIntent(key({ key: "g", ctrlKey: true }))).toBe("next");
  });

  it("closes an open search panel with Escape", () => {
    editor();
    expect(editorFindIntent(key({ key: "Escape" }))).toBeNull();
    for (const className of ["cm-search", "cm-find"]) {
      document.body.replaceChildren();
      editor();
      const panel = document.createElement("div");
      panel.className = className;
      document.body.append(panel);
      expect(editorFindIntent(key({ key: "Escape" }))).toBe("close");
    }
  });

  it("ignores pickers and hidden editors", () => {
    const picker = document.createElement("div");
    picker.dataset.filePicker = "";
    const input = document.createElement("input");
    picker.append(input);
    document.body.append(picker);
    expect(
      editorFindIntent(key({ key: "f", ctrlKey: true }, input)),
    ).toBeNull();

    const hidden = editor();
    hidden.className = "cm-editor hidden";
    expect(editorFindIntent(key({ key: "f", ctrlKey: true }))).toBeNull();
  });
});
