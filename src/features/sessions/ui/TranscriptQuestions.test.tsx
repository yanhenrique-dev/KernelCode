// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Block } from "../model/session";
import { t } from "../../../shared/lib/locale";
import type { SettledQuestion, UserQuestion } from "../model/userQuestion";
import { settledQuestionBody } from "./TranscriptQuestions";

let container: HTMLDivElement;
let root: Root;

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

function show(meta: SettledQuestion, rowTitle = "Modo de áudio") {
  const block: Block = {
    id: "q1",
    role: "tool",
    text: rowTitle,
    tool: {
      callId: "c1",
      kind: "question",
      status: "completed",
      question: meta,
    },
  };
  act(() => root.render(createElement("div", null, settledQuestionBody(block))));
  return container;
}

const audio: UserQuestion = {
  id: "audio",
  header: "Modo de áudio",
  prompt: "Qual modo de áudio devo usar?",
  multiSelect: false,
  allowCustom: false,
  options: [
    { id: "mic", label: "Microfone do dispositivo" },
    { id: "sys", label: "Áudio do sistema" },
    { id: "none", label: "Nenhum áudio" },
  ],
};

const answered = (
  question: UserQuestion,
  values: string[],
): SettledQuestion => ({
  outcome: "answered",
  questions: [question],
  answers: { [question.id]: values },
});

it("shows the chosen option as a capsule with its position", () => {
  show(answered(audio, ["mic"]));
  expect(container.textContent).toContain("Microfone do dispositivo");
  expect(container.textContent).toContain("1/3");
  const button = container.querySelector("button[aria-expanded]");
  expect(button).not.toBeNull();
  expect(button?.getAttribute("aria-expanded")).toBe("false");
});

it("names the full question inside the answer card", () => {
  show(answered(audio, ["mic"]), "Pergunta");
  expect(container.textContent).toContain(
    t("en", "transcript.question.answers"),
  );
  expect(container.textContent).toContain("Qual modo de áudio devo usar?");
  show(answered(audio, ["mic"]), "Modo de áudio");
  expect(container.textContent).toContain("Qual modo de áudio devo usar?");
});

it("reveals the other options behind the disclosure", () => {
  show(answered(audio, ["mic"]));
  expect(container.textContent).not.toContain("Áudio do sistema");
  const button = container.querySelector<HTMLButtonElement>(
    "button[aria-expanded]",
  );
  expect(button).not.toBeNull();
  act(() => button?.click());
  expect(button?.getAttribute("aria-expanded")).toBe("true");
  expect(container.textContent).toContain("Áudio do sistema");
  expect(container.textContent).toContain("Nenhum áudio");
  expect(container.textContent).toContain(
    t("en", "transcript.question.chosen"),
  );
});

it("lists every pick of a multi-select as chips", () => {
  const files: UserQuestion = {
    id: "files",
    header: "Arquivos",
    prompt: "Quais arquivos?",
    multiSelect: true,
    allowCustom: false,
    options: [
      { id: "en", label: "en.ts" },
      { id: "pt", label: "pt-BR.ts" },
      { id: "fr", label: "fr.ts" },
    ],
  };
  show(answered(files, ["en", "pt"]));
  expect(container.textContent).toContain("en.ts");
  expect(container.textContent).toContain("pt-BR.ts");
  expect(container.textContent).toContain("2/3");
  expect(container.textContent).not.toContain("fr.ts");
});

it("marks a typed answer as free text", () => {
  const branch: UserQuestion = {
    id: "branch",
    prompt: "Como devo nomear a branch?",
    multiSelect: false,
    allowCustom: true,
    options: [{ id: "default", label: "feat/default" }],
  };
  show(answered(branch, ["feat/audio-mic-camera"]), "Pergunta");
  expect(container.textContent).toContain("feat/audio-mic-camera");
  expect(container.textContent).toContain(t("en", "transcript.question.free"));
  expect(container.textContent).toContain("1/1");
});

it("shows a skipped question as a neutral capsule", () => {
  show({ outcome: "skipped", questions: [audio] });
  expect(container.textContent).toContain(
    t("en", "transcript.question.skipped"),
  );
  expect(container.querySelector("button[aria-expanded]")).toBeNull();
});

it("keeps the raw output when the answers do not map", () => {
  show({ outcome: "unknown", questions: [audio], raw: "raw tool output" });
  expect(container.textContent).toContain("raw tool output");
});
