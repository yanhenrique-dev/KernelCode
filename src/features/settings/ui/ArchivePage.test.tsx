// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import { ArchivePage } from "./ArchivePage";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("asks before deleting an archived conversation", async () => {
  const onDeleteSession = vi.fn();
  const session = {
    id: "session-1",
    title: "Archived chat",
    archived: true,
    updatedAt: 1,
    harness: "opencode",
    cwd: "/repo",
  } as unknown as SessionSummary;

  await act(async () =>
    root.render(
      createElement(ArchivePage, {
        cwd: "/repo",
        sessions: [session],
        onOpenSession: () => {},
        onArchiveSession: () => {},
        onDeleteSession,
      }),
    ),
  );

  const deletes = () =>
    [...document.querySelectorAll("button")].filter(
      (button) => button.textContent === "Delete",
    );
  await act(async () => deletes()[0]!.click());
  expect(onDeleteSession).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain(
    "Delete archived conversation?",
  );

  await act(async () => deletes()[1]!.click());
  expect(onDeleteSession).toHaveBeenCalledWith("session-1");
});
