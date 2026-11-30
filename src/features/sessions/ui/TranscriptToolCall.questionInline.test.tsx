// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "../../../shared/lib/locale";
import type { Block } from "../model/session";
import { ActivityToolRow } from "./TranscriptToolCall";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  localStorage.setItem("kernelcode.locale", "pt-BR");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const settledQuestion: Block = {
  id: "q1",
  role: "tool",
  text: "question",
  tool: {
    callId: "c1",
    kind: "question",
    title: "question",
    status: "completed",
    question: {
      outcome: "answered",
      questions: [
        {
          id: "mode",
          prompt: "Qual modo?",
          multiSelect: false,
          allowCustom: false,
          options: [
            { id: "a", label: "Primeira opção" },
            { id: "b", label: "Segunda opção" },
          ],
        },
      ],
      answers: { mode: ["a"] },
    },
  },
};

it("shows the answer capsule under the question row", () => {
  act(() => root.render(createElement(ActivityToolRow, { block: settledQuestion })));

  const capsule = container.querySelector<HTMLButtonElement>(
    "button[aria-expanded]",
  );
  expect(capsule).not.toBeNull();
  expect(container.textContent).toContain(
    t("pt-BR", "transcript.tool.question"),
  );
  expect(container.textContent).toContain("Primeira opção");
});

it("keeps the question icon visible in the folded trail", () => {
  act(() =>
    root.render(
      createElement(ActivityToolRow, { block: settledQuestion, bare: true }),
    ),
  );

  const row = container.querySelector("div[aria-label]");
  expect(row).not.toBeNull();
  expect(row?.querySelector("svg")).not.toBeNull();
});

it("names the form instead of the raw tool while the call runs", () => {
  const running: Block = {
    ...settledQuestion,
    tool: {
      ...settledQuestion.tool,
      status: "running",
      question: undefined,
      questions: [
        {
          id: "mode",
          prompt: "Qual modo?",
          multiSelect: false,
          allowCustom: true,
          options: [],
        },
      ],
    },
  };
  act(() => root.render(createElement(ActivityToolRow, { block: running })));

  const row = container.querySelector("div[aria-label]");
  expect(row).not.toBeNull();
  expect(row?.textContent).toContain(
    t("pt-BR", "transcript.tool.question_preparing"),
  );
});
