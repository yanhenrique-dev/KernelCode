// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { replaceComposerText } from "./composerTextEdit";

function field(value: string) {
  const el = document.createElement("textarea");
  el.value = value;
  document.body.append(el);
  el.focus();
  return el;
}

it("replaces the whole draft and emits one input event when execCommand is unavailable", () => {
  const el = field("hello");
  const input = vi.fn();
  el.addEventListener("input", input);
  replaceComposerText(el, "hello world", { caret: 11 });
  expect(el.value).toBe("hello world");
  expect(el.selectionStart).toBe(11);
  expect(input).toHaveBeenCalledOnce();
  el.remove();
});

it("deletes a selected token without touching the rest of the draft", () => {
  const el = field("use @old here");
  replaceComposerText(el, "", { start: 4, end: 9, caret: 4 });
  expect(el.value).toBe("use here");
  expect(el.selectionStart).toBe(4);
  el.remove();
});
