// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useReplyAnnouncement } from "./useReplyAnnouncement";

let root: Root;
let container: HTMLDivElement;

function mount(options: {
  busy: boolean | undefined;
  modelName?: string | null;
  agentName?: string;
}) {
  let announcement = "";
  function Probe() {
    announcement = useReplyAnnouncement({
      busy: options.busy,
      modelName: options.modelName,
      agentName: options.agentName,
    });
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => announcement;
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

describe("useReplyAnnouncement", () => {
  it("stays quiet until a running turn finishes", () => {
    const current = mount({ busy: true, modelName: "Claude" });
    expect(current()).toBe("");
  });

  it("announces the model that replied", () => {
    let announcement = "";
    function Probe({ busy }: { busy: boolean }) {
      announcement = useReplyAnnouncement({
        busy,
        modelName: "Claude",
        agentName: undefined,
      });
      return null;
    }
    act(() => root.render(createElement(Probe, { busy: true })));
    act(() => root.render(createElement(Probe, { busy: false })));
    expect(announcement).toContain("Claude replied at");
  });

  it("falls back to the agent name", () => {
    let announcement = "";
    function Probe({ busy }: { busy: boolean }) {
      announcement = useReplyAnnouncement({
        busy,
        modelName: null,
        agentName: "Scout",
      });
      return null;
    }
    act(() => root.render(createElement(Probe, { busy: true })));
    act(() => root.render(createElement(Probe, { busy: false })));
    expect(announcement).toContain("Scout replied at");
  });
});
