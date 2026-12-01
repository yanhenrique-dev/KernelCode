// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MonoComposer } from "./MonoComposer";
import { clearComposerDraft } from "../../sessions/model/draftCache";

const { pick } = vi.hoisted(() => ({ pick: vi.fn() }));
vi.mock("../../sessions/model/attachments", async (original) => ({
  ...(await original<typeof import("../../sessions/model/attachments")>()),
  pickAttachments: pick,
}));
vi.mock("../../sessions/hooks/useFileDrop", () => ({
  useFileDrop: () => false,
}));
vi.mock("../../../shared/ui/EmojiPicker", async () => {
  const { createElement } = await import("react");
  return {
    EmojiPickerPopover: ({ onPick }: { onPick: (emoji: string) => void }) =>
      createElement(
        "button",
        { type: "button", "data-pick": "", onClick: () => onPick("😀") },
        "pick",
      ),
  };
});

let container: HTMLDivElement;
let root: Root;
const file = {
  id: "file",
  name: "note.txt",
  kind: "file" as const,
  mimeType: "text/plain",
  size: 12,
  path: "/tmp/note.txt",
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  clearComposerDraft("chat");
  pick.mockReset().mockResolvedValue([file]);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  clearComposerDraft("chat");
  vi.unstubAllGlobals();
});

function render(extra: Partial<Parameters<typeof MonoComposer>[0]> = {}) {
  act(() =>
    root.render(
      createElement(MonoComposer, {
        sessionId: "chat",
        name: "Captain",
        onSubmit: () => true,
        ...extra,
      }),
    ),
  );
}

function form() {
  return container.querySelector("form")!;
}

function box() {
  return form().firstElementChild as HTMLElement;
}

function field() {
  return container.querySelector<HTMLTextAreaElement>(
    'textarea[aria-label="Message Captain"]',
  )!;
}

function button(label: string) {
  return container.querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"]`,
  )!;
}

it("keeps the inline structure: measure, attach, field, send", () => {
  render();

  expect(form().className).toBe(
    "mx-auto w-full max-w-4xl shrink-0 p-1.5 pt-0 font-sans",
  );
  expect(box().className).toBe(
    "agent-chat-composer relative rounded-lg border bg-content/3 backdrop-blur-sm border-content/10 has-focus:border-content/20",
  );

  const layout = box().querySelector<HTMLElement>("[data-layout]")!;
  expect(layout.dataset.layout).toBe("inline");
  expect(layout.className).toBe(
    "relative grid min-h-9 grid-cols-[1.625rem_minmax(0,1fr)_1.625rem] items-center gap-x-1.5 p-1 ",
  );

  const children = [...layout.children].map((child) => child.tagName);
  expect(children).toEqual(["DIV", "BUTTON", "TEXTAREA", "BUTTON"]);

  const measure = layout.querySelector<HTMLTextAreaElement>(
    'textarea[tabindex="-1"]',
  )!;
  expect(measure.readOnly).toBe(true);
  expect(measure.getAttribute("rows")).toBe("1");
  expect(measure.className).toBe(
    "scrollbar-none block min-w-0 w-full resize-none bg-transparent py-1 text-[13px] leading-4.5 text-content outline-none placeholder:text-content/35 col-start-2 h-0 overflow-hidden",
  );

  expect(button("Attach files").className).toBe(
    "col-start-1 grid size-6.5 place-items-center rounded-md bg-content/8 text-content/55 hover:bg-content/12 hover:text-content row-start-1",
  );
  expect(field().className).toBe(
    "scrollbar-none block min-w-0 w-full resize-none bg-transparent py-1 text-[13px] leading-4.5 text-content outline-none placeholder:text-content/35 row-start-1 col-start-2",
  );
  expect(button("Send").className).toBe(
    "primary-action grid size-6.5 place-items-center rounded-md transition-[background-color,color,transform] duration-150 active:scale-90 disabled:cursor-default col-start-3 row-start-1",
  );

  expect(field().getAttribute("placeholder")).toBe("Message Captain");
  expect(field().getAttribute("spellcheck")).toBe("true");
  expect(field().getAttribute("autocorrect")).toBe("on");
  expect(button("Send").disabled).toBe(true);
  expect(container.querySelector('button[aria-label="Add emoji"]')).toBeNull();
});

it("keeps the controls layout and the toolbar order", () => {
  render({
    tools: createElement("span", null, "Tools"),
    controls: createElement("span", null, "Model"),
  });

  expect(box().querySelector("[data-layout]")).toBeNull();
  const row = box().firstElementChild as HTMLElement;
  expect(row.className).toBe("flex items-end gap-1.5 p-1.25");
  expect(field().className).toBe(
    "scrollbar-none block min-w-0 w-full resize-none bg-transparent py-1 text-[13px] leading-4.5 text-content outline-none placeholder:text-content/35 flex-1 self-center px-1.5",
  );
  expect(button("Send").className).toBe(
    "primary-action grid size-6.5 place-items-center rounded-md transition-[background-color,color,transform] duration-150 active:scale-90 disabled:cursor-default shrink-0",
  );

  const toolbar = form().lastElementChild as HTMLElement;
  expect(toolbar.className).toBe(
    "@container flex min-w-0 items-center gap-0.5 pt-1 pl-1 pr-1.5",
  );
  expect(
    [...toolbar.children].map((child) =>
      child.getAttribute("aria-label") ?? child.textContent,
    ),
  ).toEqual(["Attach files", "Add emoji", "Tools", "Model"]);

  expect(button("Attach files").className).toBe(
    "grid size-6.5 shrink-0 place-items-center rounded-md text-content/55 transition-colors hover:bg-content/8 hover:text-content disabled:opacity-50",
  );
  expect(button("Add emoji").getAttribute("aria-expanded")).toBe("false");
  expect(button("Add emoji").disabled).toBe(false);
});

it("stacks attachments above the inline field and removes them in place", async () => {
  render();

  await act(async () => button("Attach files").click());

  expect(box().firstElementChild?.className).toBe(
    "flex flex-wrap gap-1.5 px-2.5 pt-2",
  );
  expect(
    box().querySelector<HTMLElement>("[data-layout]")!.dataset.layout,
  ).toBe("multiline");
  expect(button("Attach files").className).toContain("row-start-2");
  expect(field().className).toContain("col-span-3 col-start-1 px-1.5");
  expect(button("Send").className).toContain("row-start-2");

  expect(container.querySelector('[title="/tmp/note.txt"]')).not.toBeNull();
  act(() =>
    container
      .querySelector<HTMLButtonElement>('button[aria-label="Remove note.txt"]')!
      .click(),
  );

  expect(container.querySelector('[title="/tmp/note.txt"]')).toBeNull();
  expect(
    box().querySelector<HTMLElement>("[data-layout]")!.dataset.layout,
  ).toBe("inline");
});

it("keeps the emoji picker available only below a separate controls row", async () => {
  render({ controls: createElement("span", null, "Model") });

  const emoji = button("Add emoji");
  expect(emoji.previousElementSibling?.getAttribute("aria-label")).toBe(
    "Attach files",
  );
  await act(async () => emoji.click());
  await vi.waitFor(() =>
    expect(container.querySelector("[data-pick]")).not.toBeNull(),
  );
  expect(emoji.getAttribute("aria-expanded")).toBe("true");
  expect(emoji.className).toContain("bg-content/8 text-content");
});
