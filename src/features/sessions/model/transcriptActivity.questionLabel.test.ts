import { expect, it } from "vitest";

import { t, type Translate } from "../../../shared/lib/locale";
import type { Block } from "./session";
import { toolCallLabel } from "./transcriptActivity";

const ptBR: Translate = (key, vars) => t("pt-BR", key, vars);

function questionBlock(questionCount = 1): Block {
  return {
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
        questions: Array.from({ length: questionCount }, (_, index) => ({
          id: `q${index}`,
          prompt: "Qual opção?",
          options: [{ id: "a", label: "A" }],
        })),
        answers: {},
      },
    },
  } as unknown as Block;
}

it("translates the settled question tool label to Portuguese", () => {
  expect(toolCallLabel(questionBlock())).toBe("Question");
  expect(toolCallLabel(questionBlock(), undefined, ptBR)).toBe("pergunta");
});

it("uses the plural label when the call asked several questions", () => {
  expect(toolCallLabel(questionBlock(2), undefined, ptBR)).toBe("perguntas");
});

it("counts the questions before the call settles", () => {
  const block = questionBlock(2);
  delete block.tool!.question;
  block.tool!.questions = [
    { id: "a", prompt: "Primeira?", multiSelect: false, allowCustom: true, options: [] },
    { id: "b", prompt: "Segunda?", multiSelect: false, allowCustom: true, options: [] },
  ];
  expect(toolCallLabel(block, undefined, ptBR)).toBe("perguntas");
});

it("names the form while the question call runs", () => {
  const block = questionBlock(3);
  block.tool!.status = "running";
  expect(toolCallLabel(block)).toBe("Preparing question form");
  expect(toolCallLabel(block, undefined, ptBR)).toBe(
    "Preparando formulário de perguntas",
  );
});

it("keeps unrelated tool titles as they are", () => {
  const block = {
    id: "r1",
    role: "tool",
    text: "Read src/main.tsx",
    tool: { callId: "c2", kind: "read", status: "completed" },
  } as unknown as Block;
  expect(toolCallLabel(block, undefined, ptBR)).toContain("src/main.tsx");
});
