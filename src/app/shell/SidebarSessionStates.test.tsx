// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SidebarNoProject,
  SidebarSessionsPlaceholder,
} from "./SidebarSessionStates";

let root: Root;
let container: HTMLDivElement;

function mount(node: React.ReactNode) {
  act(() => root.render(node));
}

function placeholder(
  overrides: Partial<Parameters<typeof SidebarSessionsPlaceholder>[0]> = {},
) {
  return (
    <SidebarSessionsPlaceholder
      pendingFirstLoad={false}
      failed={false}
      empty
      inset={false}
      sessionsLabel={<span>sessions-label</span>}
      narrowedByUser={false}
      searchNarrowed={false}
      remoteProject={false}
      machineConnected
      {...overrides}
    />
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("SidebarNoProject", () => {
  it("shows the open-project action in the inset layout", () => {
    const onOpenProject = vi.fn();
    mount(<SidebarNoProject inset onOpenProject={onOpenProject} />);

    expect(container.textContent).toContain("No project folder");
    act(() => (container.querySelector("button") as HTMLButtonElement).click());
    expect(onOpenProject).toHaveBeenCalledOnce();
  });

  it("keeps the plain layout to a single line", () => {
    mount(<SidebarNoProject inset={false} onOpenProject={vi.fn()} />);

    expect(container.querySelector("button")).toBeNull();
  });
});

describe("SidebarSessionsPlaceholder", () => {
  it("stays blank during the first load", () => {
    mount(placeholder({ pendingFirstLoad: true }));

    expect(container.textContent).toBe("");
  });

  it("shows the load error before the empty state", () => {
    mount(placeholder({ failed: true }));

    expect(container.textContent).toContain("Couldn’t load sessions");
  });

  it("renders nothing when the list has rows", () => {
    mount(placeholder({ empty: false }));

    expect(container.textContent).toBe("");
  });

  it("labels a narrowed search quietly", () => {
    mount(placeholder({ narrowedByUser: true, searchNarrowed: true }));

    expect(container.textContent).toContain("sessions-label");
    expect(container.textContent).toContain("No matching sessions");
  });

  it("labels an empty filter result", () => {
    mount(placeholder({ narrowedByUser: true }));

    expect(container.textContent).toContain("No sessions match");
  });

  it("reports a disconnected remote machine", () => {
    mount(placeholder({ remoteProject: true, machineConnected: false }));

    expect(container.textContent).toContain("machine isn't connected");
  });

  it("falls back to the start hint", () => {
    mount(placeholder());

    expect(container.textContent).toContain("sessions-label");
    expect(container.textContent).toContain("Sessions you start will show up here");
  });
});
