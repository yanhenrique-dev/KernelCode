import { describe, expect, it } from "vitest";
import {
  CUSTOM_OPTION_ID,
  buildQuestionReply,
  isCustomSelection,
  isOtherOption,
  questionAnswersComplete,
  questionIsComplete,
  questionOptionByValue,
  questionPromptTitle,
  questionsFromUnknown,
  selectedAnswerLabels,
  type UserQuestion,
} from "./userQuestion";

/**
 * Locks the accepted/emitted shapes of the question model. Existing tests
 * cover the happy paths; these pin the malformed inputs and fallbacks the
 * harnesses actually send.
 */

describe("questionsFromUnknown characterization", () => {
  it("accepts the four container shapes and ignores anything else", () => {
    expect(questionsFromUnknown(undefined)).toEqual([]);
    expect(questionsFromUnknown(null)).toEqual([]);
    expect(questionsFromUnknown("questions")).toEqual([]);
    expect(questionsFromUnknown({})).toEqual([]);
    expect(questionsFromUnknown({ questions: "nope" })).toEqual([]);
    expect(
      questionsFromUnknown([{ question: "At the root" }]).map(
        (question) => question.prompt,
      ),
    ).toEqual(["At the root"]);
    expect(
      questionsFromUnknown({
        input: { questions: [{ question: "In input" }] },
      }).map((question) => question.prompt),
    ).toEqual(["In input"]);
    expect(
      questionsFromUnknown({
        input: null,
        params: { questions: [{ question: "In params" }] },
      }).map((question) => question.prompt),
    ).toEqual(["In params"]);
    expect(
      questionsFromUnknown({
        input: "no",
        params: "no",
        question: { questions: [{ question: "In question" }] },
      }).map((question) => question.prompt),
    ).toEqual(["In question"]);
    // The outer array wins over any nested one.
    expect(
      questionsFromUnknown({
        questions: [{ question: "Root" }],
        input: { questions: [{ question: "Nested" }] },
      }).map((question) => question.prompt),
    ).toEqual(["Root"]);
  });

  it("normalizes malformed options and makes every id unique", () => {
    const [question] = questionsFromUnknown({
      questions: [
        {
          id: " pick ",
          question: "  Pick one  ",
          custom: false,
          options: [
            " A ",
            "A",
            "",
            "   ",
            42,
            null,
            { label: "B" },
            { value: "C", id: "C" },
            { label: "Other" },
            { label: "B" },
          ],
        },
      ],
    });
    expect(question).toEqual({
      id: "pick",
      prompt: "Pick one",
      multiSelect: false,
      allowCustom: false,
      options: [
        { id: "A", label: "A" },
        { id: "A:2", label: "A" },
        { id: "B", label: "B" },
        { id: "C", label: "C" },
        { id: "Other", label: "Other" },
        { id: "B:2", label: "B" },
      ],
    });
  });

  it("derives custom allowance from the harness-specific flags", () => {
    const parse = (value: Record<string, unknown>) =>
      questionsFromUnknown({ questions: [value] })[0];

    expect(parse({ prompt: "Prompt only" })).toMatchObject({
      allowCustom: false,
      prompt: "Prompt only",
    });
    expect(
      parse({ prompt: "Prompt only", options: [{ label: "Other" }] }),
    ).toMatchObject({ allowCustom: true });
    expect(parse({ prompt: "P", custom: true })).toMatchObject({
      allowCustom: true,
    });
    expect(parse({ prompt: "P", custom: false })).toMatchObject({
      allowCustom: false,
    });
    expect(parse({ question: "Q", custom: false, allowCustom: true })).toMatchObject({
      allowCustom: false,
    });
    expect(parse({ question: "Q", allowCustom: true })).toMatchObject({
      allowCustom: true,
    });
    expect(parse({ header: "H" })).toMatchObject({
      header: "H",
      prompt: "H",
      allowCustom: true,
    });
    expect(parse({ custom: true })).toMatchObject({
      id: "q1",
      prompt: "Question 1",
      allowCustom: true,
    });
    // Nothing to ask and no custom answer: drop the entry.
    expect(
      questionsFromUnknown({
        questions: [{ options: [], custom: false }],
      }),
    ).toEqual([]);
  });

  it("builds prompt, header, title and duplicate-id fallbacks", () => {
    const questions = questionsFromUnknown({
      questions: [
        { header: "Format", question: "Format?" },
        { header: "Format", question: "Format?" },
        { title: "Title", prompt: "Body" },
        { question: "No id" },
        {},
      ],
    });
    expect(
      questions.map(({ id, header, prompt, multiSelect }) => ({
        id,
        header,
        prompt,
        multiSelect,
      })),
    ).toEqual([
      {
        id: "Format?",
        header: "Format",
        prompt: "Format?",
        multiSelect: false,
      },
      {
        id: "Format?:2",
        header: "Format",
        prompt: "Format?",
        multiSelect: false,
      },
      { id: "Body", header: "Title", prompt: "Body", multiSelect: false },
      { id: "No id", header: undefined, prompt: "No id", multiSelect: false },
      {
        id: "q5",
        header: undefined,
        prompt: "Question 5",
        multiSelect: false,
      },
    ]);
    expect(questionPromptTitle([])).toBe("Question");
    // Header/prompt fallback is `||`, not trimming: a whitespace-only header
    // that did not come through the parser still wins.
    expect(questionPromptTitle([{ ...questions[0]!, header: "  " }])).toBe("  ");
  });
});

describe("answer model characterization", () => {
  const question: UserQuestion = {
    id: "q",
    prompt: "Pick",
    multiSelect: false,
    allowCustom: true,
    options: [
      { id: "a", label: "  Alpha  " },
      { id: "blank", label: "   " },
      { id: "other", label: "Other" },
    ],
  };

  it("keeps the completeness rules", () => {
    expect(questionAnswersComplete([], {}, {})).toBe(false);
    expect(questionIsComplete(question, {}, { q: "   " })).toBe(false);
    expect(questionIsComplete(question, {}, { q: " custom " })).toBe(true);
    expect(questionIsComplete(question, { q: [] }, { q: "x" })).toBe(true);
    expect(questionIsComplete(question, { q: ["a", "blank"] }, {})).toBe(false);
    expect(
      questionIsComplete({ ...question, multiSelect: true }, { q: ["a", "blank"] }, {}),
    ).toBe(true);
    expect(
      questionIsComplete({ ...question, allowCustom: false }, {}, { q: "x" }),
    ).toBe(false);
    expect(
      questionIsComplete(question, { q: ["other"] }, {}),
    ).toBe(false);
    expect(
      questionIsComplete(question, { q: ["other"] }, { q: "x" }),
    ).toBe(true);
    // Options whose label is "Other" count as custom even with a stable id.
    expect(
      questionIsComplete(question, { q: ["other"] }, { q: "x" }),
    ).toBe(true);
    expect(isOtherOption({ id: "x", label: "  OTHER  " })).toBe(true);
    expect(isOtherOption({ id: "x", label: "Otherwise" })).toBe(false);
    expect(isCustomSelection(question, CUSTOM_OPTION_ID)).toBe(true);
    expect(isCustomSelection(question, "other")).toBe(true);
    expect(isCustomSelection(question, "a")).toBe(false);
    expect(isCustomSelection(question, "OTHER")).toBe(false);
  });

  it("keeps the reply shape, including the custom-only answer", () => {
    expect(buildQuestionReply([question], {}, {})).toEqual({ kind: "skipped" });
    expect(buildQuestionReply([question], {}, { q: " custom " })).toEqual({
      kind: "answered",
      answers: {},
      custom: { q: "custom" },
    });
    expect(
      buildQuestionReply([question], { q: ["a"] }, { q: "dropped" }),
    ).toEqual({ kind: "answered", answers: { q: ["a"] } });
    expect(
      buildQuestionReply([question], { q: ["other"] }, { q: " kept " }),
    ).toEqual({
      kind: "answered",
      answers: { q: ["other"] },
      custom: { q: "kept" },
    });
    expect(
      buildQuestionReply(
        [{ ...question, allowCustom: false }],
        { q: [] },
        { q: "ignored" },
      ),
    ).toEqual({ kind: "skipped" });
    // Answers for questions that were not asked are ignored.
    expect(
      buildQuestionReply([question], { other: ["x"], q: ["a"] }, {}),
    ).toEqual({ kind: "answered", answers: { q: ["a"] } });
  });

  it("maps selected ids to labels with their historical fallbacks", () => {
    const reply = { kind: "answered" as const, answers: { q: ["a", "missing", "blank"] } };
    expect(selectedAnswerLabels(question, reply)).toEqual([
      "Alpha",
      "missing",
      "blank",
    ]);
    expect(
      selectedAnswerLabels(question, {
        kind: "answered",
        answers: { q: [] },
        custom: { q: "  free text  " },
      }),
    ).toEqual(["free text"]);
    expect(
      selectedAnswerLabels(
        { ...question, allowCustom: false },
        {
          kind: "answered",
          answers: { q: [] },
          custom: { q: "free text" },
        },
      ),
    ).toEqual([]);
    expect(
      selectedAnswerLabels(question, {
        kind: "answered",
        answers: { q: ["other", "other"] },
        custom: { q: "x" },
      }),
    ).toEqual(["x", "x"]);
    expect(
      selectedAnswerLabels(question, {
        kind: "answered",
        answers: { q: ["other"] },
      }),
    ).toEqual([]);
    expect(
      questionOptionByValue(question, "  ALPHA  ")?.id,
    ).toBe("a");
    expect(questionOptionByValue(question, "  ")).toBeUndefined();
    expect(questionOptionByValue(question, "nope")).toBeUndefined();
  });
});

