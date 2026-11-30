// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GeneralPage } from "./GeneralPage";
import { loadAgentNotesEnabled } from "../model/settings";

const soundPreview = vi.hoisted(() => ({ playCue: vi.fn() }));
const notesAccess = vi.hoisted(() => ({
  enable: vi.fn(async () => undefined),
  disable: vi.fn(async () => undefined),
}));

vi.mock("../model/sounds", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../model/sounds")>()),
  playCue: soundPreview.playCue,
}));
vi.mock("../../notes/data/notesAccess", () => ({
  enableNotesAccess: notesAccess.enable,
  disableNotesAccess: notesAccess.disable,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  soundPreview.playCue.mockClear();
  notesAccess.enable.mockClear();
  notesAccess.disable.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderPage(notes?: { notesSessionId: string; notesCwd?: string }) {
  return act(async () => {
    root.render(
      createElement(GeneralPage, {
        onOpenWhatsNew: () => {},
        ...notes,
      }),
    );
  });
}

it("renders the native switches and keeps them safe while prefs load", async () => {
  await renderPage();
  expect(
    container.querySelector('[data-setting-id="sounds"]'),
  ).not.toBeNull();
  expect(
    container.querySelector('[data-setting-id="prevent-sleep"]'),
  ).not.toBeNull();
  // IPC-backed prefs have not resolved in this test; their controls must not
  // look editable on top of fallback values.
  expect(
    container.querySelector<HTMLButtonElement>(
      '[data-setting-id="prevent-sleep"] [role="switch"]',
    )!.disabled,
  ).toBe(true);
});

it("plays the real turn cue from the sound settings preview", async () => {
  await renderPage();

  const button = Array.from(
    container.querySelectorAll<HTMLButtonElement>("button"),
  ).find((candidate) => candidate.textContent === "Play example");
  expect(button).toBeDefined();
  expect(button!.disabled).toBe(false);

  await act(async () => button!.click());

  expect(soundPreview.playCue).toHaveBeenCalledWith(
    "turnFinished",
    expect.objectContaining({ category: "agentFinished" }),
    { preview: true },
  );
});

it("explains that notification sounds follow Notifications", async () => {
  await renderPage();

  expect(container.textContent).toContain(
    "Notification sounds follow Notifications and your system sound settings",
  );
});

it("keeps agent Notes access off by default", async () => {
  await renderPage();

  const row = container.querySelector('[data-setting-id="agent-notes"]');
  expect(row).not.toBeNull();
  const toggle = row!.querySelector('[role="switch"]');
  expect(toggle?.getAttribute("aria-checked")).toBe("false");
  expect(toggle?.getAttribute("aria-label")).toBe("Agents can read Notes");
});

it("shows the sound volume slider at 50 percent by default", async () => {
  await renderPage();

  const row = container.querySelector('[data-setting-id="sounds-volume"]');
  expect(row?.textContent).toContain("50%");
});

it("does not tie the copy cue to a finished turn", async () => {
  await renderPage();

  expect(container.textContent).not.toContain("Copy on a finished turn");
});

it("grants and revokes notes access with the toggle", async () => {
  await renderPage({ notesSessionId: "session-1", notesCwd: "/project" });
  const toggle = container.querySelector<HTMLElement>(
    '[data-setting-id="agent-notes"] [role="switch"]',
  )!;
  expect(toggle.getAttribute("aria-checked")).toBe("false");

  await act(async () => toggle.click());
  expect(notesAccess.enable).toHaveBeenCalledWith("session-1", "/project");
  expect(loadAgentNotesEnabled()).toBe(true);

  await act(async () => toggle.click());
  expect(notesAccess.disable).toHaveBeenCalledWith("session-1");
  expect(loadAgentNotesEnabled()).toBe(false);
});

it("saves the flag without granting when the session has no project", async () => {
  await renderPage({ notesSessionId: "session-1" });
  const toggle = container.querySelector<HTMLElement>(
    '[data-setting-id="agent-notes"] [role="switch"]',
  )!;
  await act(async () => toggle.click());
  expect(loadAgentNotesEnabled()).toBe(true);
  expect(notesAccess.enable).not.toHaveBeenCalled();
});
