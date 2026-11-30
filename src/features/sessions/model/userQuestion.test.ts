import { describe, expect, it } from "vitest";
import {
  CUSTOM_OPTION_ID,
  buildQuestionReply,
  questionAnswersComplete,
  questionIsComplete,
  questionPromptTitle,
  questionsFromUnknown,
  selectedAnswerLabels,
  settledQuestion,
} from "./userQuestion";

describe("questionsFromUnknown", () => {
  it("parses Claude-style AskUserQuestion input", () => {
    const questions = questionsFromUnknown({
      questions: [
        {
          header: "Format",
          question: "How should I format the output?",
          multiSelect: false,
          options: [
            { label: "Summary", description: "Brief overview" },
            { label: "Detailed", description: "Full explanation" },
          ],
        },
        {
          header: "Sections",
          question: "Which sections should I include?",
          multiSelect: true,
          options: [
            { label: "Introduction" },
            { label: "Conclusion" },
          ],
        },
      ],
    });
    expect(questions).toHaveLength(2);
    expect(questions[0]).toMatchObject({
      prompt: "How should I format the output?",
      header: "Format",
      multiSelect: false,
      allowCustom: true,
    });
    expect(questions[1]?.multiSelect).toBe(true);
    expect(questionPromptTitle(questions)).toBe("Format");
  });

  it("parses Cursor-style ask_question params without adding Other", () => {
    const questions = questionsFromUnknown({
      title: "Need input",
      questions: [
        {
          id: "q1",
          prompt: "Which mode should I use?",
          allowMultiple: true,
          options: [
            { id: "agent", label: "Agent" },
            { id: "plan", label: "Plan" },
          ],
        },
      ],
    });
    expect(questions[0]).toMatchObject({
      id: "q1",
      prompt: "Which mode should I use?",
      multiSelect: true,
      allowCustom: false,
    });
    expect(questions[0]?.options.map((option) => option.id)).toEqual([
      "agent",
      "plan",
    ]);
  });

  it("honors OpenCode custom/multiple flags", () => {
    const questions = questionsFromUnknown({
      questions: [
        {
          question: "Pick a name",
          multiple: false,
          custom: false,
          options: [{ label: "Alpha" }],
        },
      ],
    });
    expect(questions[0]).toMatchObject({
      prompt: "Pick a name",
      multiSelect: false,
      allowCustom: false,
    });
  });
});

describe("question answers", () => {
  const questions = questionsFromUnknown({
    questions: [
      {
        question: "Which file?",
        options: [{ label: "a.ts" }, { label: "b.ts" }],
      },
    ],
  });
  const question = questions[0]!;

  it("requires a selection before continue", () => {
    expect(questionAnswersComplete(questions, {}, {})).toBe(false);
    expect(
      questionAnswersComplete(questions, { [question.id]: ["a.ts"] }, {}),
    ).toBe(true);
  });

  it("requires custom text when Other is selected", () => {
    expect(
      questionAnswersComplete(
        questions,
        { [question.id]: [CUSTOM_OPTION_ID] },
        {},
      ),
    ).toBe(false);
    expect(
      questionAnswersComplete(
        questions,
        { [question.id]: [CUSTOM_OPTION_ID] },
        { [question.id]: "c.ts" },
      ),
    ).toBe(true);
  });

  it("maps selected ids back to labels and custom text", () => {
    expect(
      selectedAnswerLabels(question, {
        kind: "answered",
        answers: { [question.id]: ["b.ts"] },
      }),
    ).toEqual(["b.ts"]);
    expect(
      selectedAnswerLabels(question, {
        kind: "answered",
        answers: { [question.id]: [CUSTOM_OPTION_ID] },
        custom: { [question.id]: "c.ts" },
      }),
    ).toEqual(["c.ts"]);
  });
});

describe("buildQuestionReply", () => {
  const questions = questionsFromUnknown({
    questions: [
      {
        question: "Language?",
        header: "Language",
        options: [{ label: "TypeScript" }, { label: "JavaScript" }],
      },
      {
        question: "Which files?",
        header: "Files",
        multiSelect: true,
        options: [{ label: "a.ts" }, { label: "b.ts" }],
      },
    ],
  });
  const language = questions[0]!;
  const files = questions[1]!;

  it("skips the whole prompt when no question was answered", () => {
    expect(buildQuestionReply(questions, {}, {})).toEqual({ kind: "skipped" });
    expect(questionIsComplete(language, {}, {})).toBe(false);
  });

  it("keeps answers for questions that were filled and drops skipped ones", () => {
    expect(
      buildQuestionReply(
        questions,
        { [files.id]: ["a.ts", "b.ts"] },
        {},
      ),
    ).toEqual({
      kind: "answered",
      answers: { [files.id]: ["a.ts", "b.ts"] },
    });
  });

  it("drops custom text when a predefined option won", () => {
    expect(
      buildQuestionReply(
        questions,
        { [language.id]: ["TypeScript"] },
        { [language.id]: "Python" },
      ),
    ).toEqual({
      kind: "answered",
      answers: { [language.id]: ["TypeScript"] },
    });
  });

  it("includes every completed question", () => {
    expect(
      buildQuestionReply(
        questions,
        {
          [language.id]: [CUSTOM_OPTION_ID],
          [files.id]: ["a.ts"],
        },
        { [language.id]: "Python" },
      ),
    ).toEqual({
      kind: "answered",
      answers: {
        [language.id]: [CUSTOM_OPTION_ID],
        [files.id]: ["a.ts"],
      },
      custom: { [language.id]: "Python" },
    });
  });
});

describe("settledQuestion", () => {
  function promptFixture(options: Record<string, string> = {}): ReturnType<
    typeof questionsFromUnknown
  > {
    void options;
    return questionsFromUnknown({
      questions: [
        {
          header: "Format",
          question: "How should I format the output?",
          multiSelect: false,
          options: [
            { label: "Summary", description: "Brief overview" },
            { label: "Detailed", description: "Full explanation" },
          ],
        },
        {
          header: "Sections",
          question: "Which sections should I include?",
          multiSelect: true,
          options: [{ label: "Introduction" }, { label: "Body" }],
        },
      ],
    });
  }

  it("tracks skipped calls from empty positional answers", () => {
    const settled = settledQuestion(promptFixture(), JSON.stringify([[], []]));
    expect(settled?.outcome).toBe("skipped");
    expect(settled?.answers).toBeUndefined();
    expect(settled).toEqual({
      questions: expect.any(Array),
      outcome: "skipped",
    });
  });

  it("maps positional answer arrays by their question order", () => {
    const settled = settledQuestion(
      promptFixture(),
      JSON.stringify([["Detailed"], ["Introduction", "Body"]]),
    );
    expect(settled?.outcome).toBe("answered");
    expect(settled?.answers).toEqual({
      "How should I format the output?": ["Detailed"],
      "Which sections should I include?": ["Introduction", "Body"],
    });
  });

  it("maps per-question records by their prompt", () => {
    const settled = settledQuestion(
      promptFixture(),
      JSON.stringify([
        { question: "How should I format the output?", answers: ["Summary"] },
        { prompt: "Which sections should I include?", selected: ["Body"] },
      ]),
    );
    expect(settled?.outcome).toBe("answered");
    expect(settled?.answers).toEqual({
      "How should I format the output?": ["Summary"],
      "Which sections should I include?": ["Body"],
    });
  });

  it("maps keyed answers onto their question ids", () => {
    const seen = questionsFromUnknown({
      questions: [
        { id: "spec_format", question: "Format?", options: [{ label: "Fast" }] },
      ],
    });
    const settled = settledQuestion(seen, JSON.stringify({ spec_format: "Fast" }));
    expect(settled?.outcome).toBe("answered");
    expect(settled?.answers).toEqual({ spec_format: ["Fast"] });
  });

  it("maps an answer batch by question id", () => {
    const seen = questionsFromUnknown({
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
          options: [{ label: "Introduction" }],
        },
      ],
    });
    const settled = settledQuestion(
      seen,
      JSON.stringify({
        answers: [
          { id: "format", selected: ["Detailed"] },
          { id: "sections", selected: [], custom: "Só a introdução" },
        ],
      }),
    );
    expect(settled?.outcome).toBe("answered");
    expect(settled?.answers).toEqual({
      format: ["Detailed"],
      sections: ["Só a introdução"],
    });
    expect(settled?.choices).toEqual(["Detailed", "Só a introdução"]);
  });

  it("treats an all-skipped batch as skipped", () => {
    const settled = settledQuestion(
      promptFixture(),
      JSON.stringify({
        answers: [
          { id: "Format", selected: [] },
          { id: "Sections", selected: [] },
        ],
      }),
    );
    expect(settled?.outcome).toBe("skipped");
    expect(settled?.answers).toBeUndefined();
  });

  it("does not read a timed pending result as answers", () => {
    const settled = settledQuestion(
      promptFixture(),
      JSON.stringify({ pending: true, callId: "call_1", message: "Wait" }),
    );
    expect(settled?.outcome).toBe("unknown");
  });

  it("keeps unmatched answer text as the question's own answer", () => {
    const seen = questionsFromUnknown({
      questions: [
        { id: "spec_format", question: "Format?", options: [{ label: "Fast" }, { label: "Safe" }] },
      ],
    });
    const settled = settledQuestion(seen, JSON.stringify({ spec_format: "Whisper quiet" }));
    expect(settled?.outcome).toBe("answered");
    expect(settled?.answers).toEqual({ spec_format: ["Whisper quiet"] });
  });

  it("reads the OpenCode answer sentence", () => {
    const settled = settledQuestion(
      promptFixture(),
      'User has answered your questions: "How should I format the output?"="Detailed". You can now continue with the user\'s answers in mind.',
    );
    expect(settled?.outcome).toBe("answered");
    expect(settled?.answers).toEqual({
      "How should I format the output?": ["Detailed"],
    });
    expect(settled?.choices).toEqual(["Detailed"]);
  });

  it("maps several answers in the order they were asked", () => {
    const settled = settledQuestion(
      promptFixture(),
      'User has answered your questions: "How should I format the output?"="Detailed", "Which sections should I include?"="Introduction". You can now continue.',
    );
    expect(settled?.outcome).toBe("answered");
    expect(settled?.answers).toEqual({
      "How should I format the output?": ["Detailed"],
      "Which sections should I include?": ["Introduction"],
    });
    expect(settled?.choices).toEqual(["Detailed", "Introduction"]);
  });

  it("keeps the chosen labels even when the question text drifts", () => {
    const settled = settledQuestion(
      promptFixture(),
      'User has answered your questions: "Format?"="Detailed". You can now continue.',
    );
    expect(settled?.outcome).toBe("answered");
    expect(settled?.choices).toEqual(["Detailed"]);
  });

  it("reads a skip out of plain output text", () => {
    const settled = settledQuestion(promptFixture(), "The user skipped the question.");
    expect(settled?.outcome).toBe("skipped");
    expect(settled?.raw).toBe("The user skipped the question.");
  });

  it("falls back to the raw output when nothing maps", () => {
    const settled = settledQuestion(promptFixture(), "User picked Fast");
    expect(settled?.outcome).toBe("unknown");
    expect(settled?.raw).toBe("User picked Fast");
  });

  it("returns nothing without questions", () => {
    expect(settledQuestion([], "anything")).toBeUndefined();
  });
});
