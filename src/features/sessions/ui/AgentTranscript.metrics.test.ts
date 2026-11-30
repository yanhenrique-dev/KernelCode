// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LOCALE_KEY } from "../../../shared/lib/locale";
import { AgentTranscript } from "./AgentTranscript";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  localStorage.clear();
  localStorage.setItem(LOCALE_KEY, "pt-BR");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("writes metric labels and counts in the reader's locale", () => {
  act(() =>
    root.render(
      createElement(AgentTranscript, {
        blocks: [
          {
            id: "ask",
            role: "user",
            text: "Rode a suíte",
            startedAt: 1_000,
            durationMs: 2_000,
            turnMetrics: {
              inputTokens: 12_500,
              outputTokens: 3_200,
              cacheReadTokens: 48_000,
            },
          },
          { id: "reply", role: "assistant", text: "Tudo verde." },
        ],
      }),
    ),
  );

  const badge = container.querySelector<HTMLElement>(
    '[role="img"][aria-label^="Métricas do turno"]',
  );
  expect(badge).not.toBeNull();
  const label = badge!.getAttribute("aria-label")!.replace(/\u00a0/g, " ");
  expect(label).toContain("12,5 mil de entrada");
  expect(label).toContain("3,2 mil de saída");
  expect(label).toContain("48 mil em cache");
  expect(label).not.toContain("input");
  expect(label).not.toContain("cached");
});
