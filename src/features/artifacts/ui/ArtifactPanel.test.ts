// @vitest-environment happy-dom
import { Fragment, act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { copyMessage } from "../../../platform/tauri/clipboard";
import { ARTIFACTS_CHANGED_EVENT, type Artifact } from "../data/artifacts";
import {
  dialogsCurrent,
  dialogsResetForTests,
} from "../../../shared/lib/dialogs";
import { DialogsHost } from "../../../shared/ui/DialogsHost";
import { ArtifactReader } from "./ArtifactPanel";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../sessions/ui/AgentMarkdown", () => ({
  AgentMarkdown: ({ text }: { text: string }) =>
    createElement("div", null, text),
}));
vi.mock("../../../platform/tauri/clipboard", () => ({
  copyMessage: vi.fn().mockResolvedValue(undefined),
}));

const report: Artifact = {
  id: "doc-report",
  kind: "document",
  title: "PR review",
  body: "Detailed report",
  createdAt: 1,
  updatedAt: 2,
};
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(invoke).mockReset();
  dialogsResetForTests();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  dialogsResetForTests();
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A button inside the open dialog, matched by its exact label. */
function dialogButton(label: string): HTMLButtonElement {
  const button = Array.from(document.body.querySelectorAll("button")).find(
    (entry) => entry.textContent === label,
  );
  expect(button, `dialog button “${label}”`).toBeTruthy();
  return button as HTMLButtonElement;
}

it("loads document artifacts through their own command and closes with Escape", async () => {
  vi.mocked(invoke).mockResolvedValue(report);
  const onClose = vi.fn();
  await act(async () =>
    root.render(
      createElement(ArtifactReader, { id: report.id, onClose }),
    ),
  );
  expect(invoke).toHaveBeenCalledWith("artifacts_get", { id: report.id });
  expect(container.textContent).toContain(report.body);
  const copy = container.querySelector<HTMLButtonElement>(
    'header [aria-label="Copy document"]',
  )!;
  expect(copy.nextElementSibling?.getAttribute("aria-label")).toBe(
    "Hide document",
  );
  expect(
    container.querySelector('article [aria-label="Copy document"]'),
  ).toBeNull();
  await act(async () => copy.click());
  expect(copyMessage).toHaveBeenCalledWith(report.body);
  act(() =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  );
  expect(onClose).toHaveBeenCalledOnce();
});

it("keeps a revised document when an older read finishes after refresh", async () => {
  let finish!: (value: Artifact) => void;
  vi.mocked(invoke).mockImplementationOnce(
    () =>
      new Promise<Artifact>((resolve) => {
        finish = resolve;
      }),
  );
  act(() =>
    root.render(
      createElement(ArtifactReader, {
        id: report.id,
        onClose: vi.fn(),
      }),
    ),
  );
  vi.mocked(invoke).mockResolvedValue({ ...report, body: "Revised report" });
  await act(async () =>
    window.dispatchEvent(new Event(ARTIFACTS_CHANGED_EVENT)),
  );
  await act(async () => finish(report));
  expect(container.textContent).toContain("Revised report");
  expect(container.textContent).not.toContain("Detailed report");
});

it("shows missing documents without falling back to Notes", async () => {
  vi.mocked(invoke).mockResolvedValue(null);
  await act(async () =>
    root.render(
      createElement(ArtifactReader, {
        id: report.id,
        onClose: vi.fn(),
      }),
    ),
  );
  expect(container.textContent).toContain("no longer available");
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("can cancel deletion, keeps the reader on failure, and closes after a successful retry", async () => {
  const onClose = vi.fn();
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "artifacts_delete") throw new Error("Storage failed");
    return report;
  });
  // The confirm dialog arrives through the app's DialogsHost.
  await act(async () =>
    root.render(
      createElement(
        Fragment,
        null,
        createElement(ArtifactReader, { id: report.id, onClose }),
        createElement(DialogsHost),
      ),
    ),
  );
  const button = container.querySelector<HTMLButtonElement>(
    'header [aria-label="Delete document"]',
  )!;
  await act(async () => button.click());
  // The dialog asks, the delete has not started.
  expect(dialogsCurrent()).toMatchObject({
    mode: "confirm",
    text: `Delete “${report.title}”?`,
  });
  expect(invoke).not.toHaveBeenCalledWith("artifacts_delete", {
    id: report.id,
  });
  // Decline...
  await act(async () => dialogButton("Cancel").click());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  expect(invoke).not.toHaveBeenCalledWith("artifacts_delete", {
    id: report.id,
  });
  // ...then accept and hit the failure path; the reader stays open.
  await act(async () => button.click());
  await act(async () => dialogButton("OK").click());
  // The confirm's fade-out (180ms) completes before its promise settles.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 260));
  });
  expect(invoke).toHaveBeenCalledWith("artifacts_delete", { id: report.id });
  expect(container.textContent).toContain("Could not delete this document.");
  expect(container.textContent).toContain(report.body);
  expect(onClose).not.toHaveBeenCalled();
  // Storage recovers and the retry succeeds.
  vi.mocked(invoke).mockResolvedValue(undefined);
  await act(async () => button.click());
  await act(async () => dialogButton("OK").click());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 260));
  });
  await act(async () => {
    await Promise.resolve();
  });
  expect(onClose).toHaveBeenCalledOnce();
});
