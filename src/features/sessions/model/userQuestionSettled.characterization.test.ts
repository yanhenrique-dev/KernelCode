import { describe, expect, it } from "vitest";
import {
  CUSTOM_OPTION_ID,
  buildQuestionReply,
  questionsFromUnknown,
  settledQuestion,
  type UserQuestion,
} from "./userQuestion";

/**
 * Locks how a settled question call is read back: positional arrays,
 * per-question records, keyed maps, plain prose and malformed output.
 */

describe("settledQuestion characterization", () => {
  function fixture(): UserQuestion[] {
    return questionsFromUnknown({
      questions: [
        {
          id: "format",
          header: "Format",
          question: "How should I format the output?",
          options: [{ label: "Summary" }, { label: "Detailed" }],
        },
        {
          id: "sections",
          header: "Sections",
          question: "Which sections should I include?",
          multiSelect: true,
          options: [{ label: "Intro" }, { label: "Body" }],
        },
      ],
    });
  }

  it("reads positional, per-question and keyed shapes", () => {
    const questions = fixture();
    expect(
      settledQuestion(
        questions,
        JSON.stringify([["Detailed"], ["Intro", "Body"]]),
      ),
    ).toEqual({
      questions,
      outcome: "answered",
      answers: { format: ["Detailed"], sections: ["Intro", "Body"] },
      choices: ["Detailed", "Intro", "Body"],
    });
    expect(
      settledQuestion(
        questions,
        JSON.stringify([
          { question: "Format", answers: ["Summary"] },
          { prompt: "Which sections should I include?", selected: ["Body"] },
        ]),
      ),
    ).toEqual({
      questions,
      outcome: "answered",
      answers: { format: ["Summary"], sections: ["Body"] },
      choices: ["Summary", "Body"],
    });
    expect(
      settledQuestion(
        questions,
        JSON.stringify({ FORMAT: "Detailed", sections: null }),
      ),
    ).toEqual({
      questions,
      outcome: "answered",
      answers: { format: ["Detailed"] },
      choices: ["Detailed"],
    });
    // Unknown keys fall back to the question at the same position.
    expect(
      settledQuestion(questions, JSON.stringify({ whatever: ["x"] })),
    ).toEqual({
      questions,
      outcome: "answered",
      answers: { format: ["x"] },
      choices: ["x"],
    });
  });

  it("keeps primitive answer values and null positional entries", () => {
    const [single] = questionsFromUnknown({
      questions: [{ id: "one", question: "One?", options: [{ label: "A" }] }],
    });
    expect(settledQuestion([single], JSON.stringify([3, true, ""]))).toEqual({
      questions: [single],
      outcome: "answered",
      answers: { one: ["3", "true"] },
      choices: ["3", "true"],
    });
    const two = fixture();
    expect(settledQuestion(two, JSON.stringify([[null], "Body"]))).toEqual({
      questions: two,
      outcome: "answered",
      answers: { sections: ["Body"] },
      choices: ["Body"],
    });
    expect(settledQuestion(two, JSON.stringify([[], []]))).toEqual({
      questions: two,
      outcome: "skipped",
    });
  });

  it("reads the answer batch and appends its custom text", () => {
    const questions = fixture();
    expect(
      settledQuestion(
        questions,
        JSON.stringify({
          answers: [
            { id: "format", selected: ["Detailed"] },
            {
              id: "sections",
              selected: ["Body"],
              custom: " only the body ",
            },
          ],
        }),
      ),
    ).toEqual({
      questions,
      outcome: "answered",
      answers: { format: ["Detailed"], sections: ["Body", "only the body"] },
      choices: ["Detailed", "Body", "only the body"],
    });
    expect(
      settledQuestion(
        questions,
        JSON.stringify({
          answers: [{ selected: [], custom: "free" }],
        }),
      ),
    ).toEqual({
      questions,
      outcome: "answered",
      answers: { format: ["free"] },
      choices: ["free"],
    });
    // A custom value already selected by name is not repeated.
    expect(
      settledQuestion(
        questions,
        JSON.stringify({
          answers: [{ id: "format", selected: ["Summary", "Summary"] }],
        }),
      )?.answers,
    ).toEqual({ format: ["Summary", "Summary"] });
  });

  it("reads record values from every accepted field", () => {
    const [question] = questionsFromUnknown({
      questions: [{ id: "one", question: "One?" }],
    });
    for (const key of ["label", "value", "id", "answer", "text", "custom", "other"]) {
      expect(
        settledQuestion([question], { one: [{ [key]: ` ${key} ` }] })?.answers,
      ).toEqual({ one: [key] });
    }
    expect(settledQuestion([question], { one: [null, [], " x "] })?.answers).toEqual({
      one: ["x"],
    });
  });

  it("keeps malformed output as raw text or unknown", () => {
    const questions = fixture();
    expect(settledQuestion(questions, " {not json")).toEqual({
      questions,
      outcome: "unknown",
      raw: "{not json",
    });
    expect(settledQuestion(questions, "null")).toEqual({
      questions,
      outcome: "unknown",
      raw: "null",
    });
    expect(settledQuestion(questions, 42)).toEqual({ questions, outcome: "unknown" });
    expect(settledQuestion(questions, "   ")).toEqual({
      questions,
      outcome: "unknown",
    });
    expect(
      settledQuestion(questions, "declined to answer the questions"),
    ).toEqual({
      questions,
      outcome: "skipped",
      raw: "declined to answer the questions",
    });
    expect(settledQuestion(questions, "no answer yet")).toEqual({
      questions,
      outcome: "skipped",
      raw: "no answer yet",
    });
    expect(settledQuestion([], "anything")).toBeUndefined();
  });

  it("keeps the OpenCode sentence parser and its escape handling", () => {
    const questions = fixture();
    expect(
      settledQuestion(
        questions,
        'User has answered your questions: "How should I format the output?"="Detailed", "Which sections should I include?"="Intro". Done.',
      ),
    ).toEqual({
      questions,
      outcome: "answered",
      answers: { format: ["Detailed"], sections: ["Intro"] },
      choices: ["Detailed", "Intro"],
    });
    expect(
      settledQuestion(
        questions,
        'User has answered your questions: "Format?"="A \\"quote\\" and a \\\\ slash\\nnext". Done.',
      ),
    ).toEqual({
      questions,
      outcome: "answered",
      answers: {
        format: ['A "quote" and a \\ slash\nnext'],
      },
      choices: ['A "quote" and a \\ slash\nnext'],
    });
    // Unmatched question text falls back by position, and extra pairs stay in
    // the choices list even when no question is left to hold them.
    expect(
      settledQuestion(
        questions,
        'User has answered your questions: "Format?"="Detailed", "Sections?"="Body", "Extra?"="ignored". Done.',
      ),
    ).toEqual({
      questions,
      outcome: "answered",
      answers: { format: ["Detailed"], sections: ["Body"] },
      choices: ["Detailed", "Body", "ignored"],
    });
    // The answered marker without pairs is not an answer; the skip regex runs.
    expect(
      settledQuestion(questions, "User has answered your questions: skipped"),
    ).toEqual({
      questions,
      outcome: "skipped",
      raw: "User has answered your questions: skipped",
    });
  });
});

describe("userQuestion fuzz invariants", () => {
  function makeRng(seed: number) {
    let state = seed >>> 0;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x100000000;
    };
  }

  function randomValue(rng: () => number, depth = 0): unknown {
    const pick = (length: number) => Math.floor(rng() * length);
    if (depth >= 3) {
      return ["", " ", "text", "Other", "x:2", null, 1, false][pick(8)];
    }
    switch (pick(6)) {
      case 0:
        return null;
      case 1:
        return rng() < 0.5;
      case 2:
        return Math.floor(rng() * 5);
      case 3:
        return ["", " ", "Question", " Other ", "id", "x:2"][pick(6)];
      case 4:
        return Array.from({ length: pick(4) }, () => randomValue(rng, depth + 1));
      default: {
        const keys = [
          "questions",
          "input",
          "params",
          "question",
          "prompt",
          "header",
          "title",
          "id",
          "options",
          "label",
          "value",
          "text",
          "description",
          "detail",
          "custom",
          "allowCustom",
          "multiSelect",
          "allowMultiple",
          "multiple",
          "answers",
          "selected",
          "pending",
        ];
        const record: Record<string, unknown> = {};
        for (let index = 0; index < 1 + pick(4); index += 1) {
          record[keys[pick(keys.length)]] = randomValue(rng, depth + 1);
        }
        return record;
      }
    }
  }

  it("never throws and keeps the question shape closed", () => {
    const rng = makeRng(0x5eed);
    for (let run = 0; run < 250; run += 1) {
      const input = randomValue(rng);
      const questions = questionsFromUnknown(input);
      const questionIds = new Set<string>();
      for (const question of questions) {
        expect(question.prompt.trim()).not.toBe("");
        expect(question.id.trim()).not.toBe("");
        expect(questionIds.has(question.id)).toBe(false);
        questionIds.add(question.id);
        const optionIds = new Set<string>();
        for (const option of question.options) {
          expect(option.label.trim()).not.toBe("");
          expect(option.id.trim()).not.toBe("");
          expect(optionIds.has(option.id)).toBe(false);
          optionIds.add(option.id);
        }
      }
      const output = settledQuestion(questions, input);
      const serialized = settledQuestion(questions, JSON.stringify(input));
      for (const settled of [output, serialized]) {
        if (!settled) continue;
        expect(["answered", "skipped", "unknown"]).toContain(settled.outcome);
        if (settled.outcome === "answered") {
          expect(settled.answers).toBeTypeOf("object");
          expect(settled.choices).toBeInstanceOf(Array);
          for (const values of Object.values(settled.answers ?? {})) {
            expect(values.length).toBeGreaterThan(0);
            expect(values.every((value) => value.trim().length > 0)).toBe(true);
          }
        } else {
          expect(settled.answers).toBeUndefined();
        }
      }
      const answers: Record<string, string[]> = {};
      const custom: Record<string, string> = {};
      for (const question of questions) {
        if (rng() < 0.5) {
          answers[question.id] = Array.from(
            { length: Math.floor(rng() * 3) },
            () => ["a", "Other", CUSTOM_OPTION_ID, ""][Math.floor(rng() * 4)],
          );
        }
        if (rng() < 0.5) custom[question.id] = ["", " ", "free"][Math.floor(rng() * 3)];
      }
      const reply = buildQuestionReply(questions, answers, custom);
      if (reply.kind === "skipped") continue;
      for (const [id, values] of Object.entries(reply.answers)) {
        expect(questionIds.has(id)).toBe(true);
        expect(values.length).toBeGreaterThan(0);
      }
      for (const [id, text] of Object.entries(reply.custom ?? {})) {
        expect(questionIds.has(id)).toBe(true);
        expect(text).toBe(text.trim());
        expect(text).not.toBe("");
      }
    }
  });
});
