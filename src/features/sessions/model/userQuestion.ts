/** Shared clarifying-question model for every harness that can ask the user. */

export const CUSTOM_OPTION_ID = "__custom__";

export type UserQuestionOption = {
  id: string;
  label: string;
  description?: string;
};

export type UserQuestion = {
  id: string;
  header?: string;
  prompt: string;
  multiSelect: boolean;
  allowCustom: boolean;
  options: UserQuestionOption[];
};

export type UserQuestionPrompt = {
  requestId: number;
  title?: string;
  questions: UserQuestion[];
  /** Deadline owned by the harness; interaction can disable automatic skipping. */
  autoResolveAt?: number;
};

export type UserQuestionReply =
  | {
      kind: "answered";
      answers: Record<string, string[]>;
      custom?: Record<string, string>;
    }
  | { kind: "skipped" };

export function questionsFromUnknown(value: unknown): UserQuestion[] {
  const rec = asRecord(value);
  const nested =
    asRecord(rec?.input) ?? asRecord(rec?.params) ?? asRecord(rec?.question);
  const raw = firstArray(
    rec?.questions,
    nested?.questions,
    Array.isArray(value) ? value : undefined,
  );
  const usedIds = new Set<string>();
  return raw.flatMap((item, index) => {
    const parsed = questionFromUnknown(item, index, usedIds);
    return parsed ? [parsed] : [];
  });
}

export function questionPromptTitle(questions: UserQuestion[]): string {
  const first = questions[0];
  return first?.header || first?.prompt || "Question";
}

export function questionIsComplete(
  question: UserQuestion,
  answers: Record<string, string[]>,
  custom: Record<string, string> = {},
): boolean {
  const selected = answers[question.id] ?? [];
  if (selected.length === 0) {
    return question.allowCustom && !!custom[question.id]?.trim();
  }
  if (!question.multiSelect && selected.length !== 1) return false;
  return selected.every((id) => {
    if (!isCustomSelection(question, id)) return true;
    return !!custom[question.id]?.trim();
  });
}

export function questionAnswersComplete(
  questions: UserQuestion[],
  answers: Record<string, string[]>,
  custom: Record<string, string> = {},
): boolean {
  if (questions.length === 0) return false;
  return questions.every((question) =>
    questionIsComplete(question, answers, custom),
  );
}

/** Skip every question → skipped. Any answered question → answered with those only. */
export function buildQuestionReply(
  questions: UserQuestion[],
  answers: Record<string, string[]>,
  custom: Record<string, string> = {},
): UserQuestionReply {
  const answered = questions.filter((question) =>
    questionIsComplete(question, answers, custom),
  );
  if (answered.length === 0) return { kind: "skipped" };
  const nextAnswers: Record<string, string[]> = {};
  const nextCustom: Record<string, string> = {};
  for (const question of answered) {
    const selected = answers[question.id];
    if (selected?.length) nextAnswers[question.id] = selected;
    const text = custom[question.id]?.trim();
    // Switching from "Other" to a predefined option must drop the old text,
    // or the provider receives both answers.
    const usesCustom =
      !selected?.length || selected.some((id) => isCustomSelection(question, id));
    if (text && usesCustom) nextCustom[question.id] = text;
  }
  return {
    kind: "answered",
    answers: nextAnswers,
    ...(Object.keys(nextCustom).length > 0 ? { custom: nextCustom } : {}),
  };
}

export function selectedAnswerLabels(
  question: UserQuestion,
  reply: Extract<UserQuestionReply, { kind: "answered" }>,
): string[] {
  const custom = reply.custom?.[question.id]?.trim();
  const selected = reply.answers[question.id] ?? [];
  if (selected.length === 0 && custom && question.allowCustom) return [custom];
  return selected.flatMap((id) => {
    if (isCustomSelection(question, id)) return custom ? [custom] : [];
    const option = question.options.find((item) => item.id === id);
    const label = option?.label.trim() || id.trim();
    return label ? [label] : [];
  });
}

export function isCustomSelection(
  question: UserQuestion,
  optionId: string,
): boolean {
  if (optionId === CUSTOM_OPTION_ID) return true;
  const option = question.options.find((item) => item.id === optionId);
  return option ? isOtherOption(option) : false;
}

export function isOtherOption(option: UserQuestionOption): boolean {
  return option.id === CUSTOM_OPTION_ID || /^other$/i.test(option.label.trim());
}

function questionFromUnknown(
  value: unknown,
  index: number,
  usedIds: Set<string>,
): UserQuestion | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const prompt =
    stringField(rec, "question") ??
    stringField(rec, "prompt") ??
    stringField(rec, "text") ??
    stringField(rec, "header");
  const options = optionsFromUnknown(rec.options);
  const allowCustom = customAllowed(rec, options);
  if (!prompt && options.length === 0 && !allowCustom) return null;
  const header = stringField(rec, "header") ?? stringField(rec, "title");
  return {
    id: uniqueId(
      stringField(rec, "id") ?? prompt ?? header ?? `q${index + 1}`,
      usedIds,
    ),
    ...(header ? { header } : {}),
    prompt: prompt || header || `Question ${index + 1}`,
    multiSelect:
      rec.multiSelect === true ||
      rec.allowMultiple === true ||
      rec.multiple === true,
    allowCustom,
    options,
  };
}

function optionsFromUnknown(value: unknown): UserQuestionOption[] {
  if (!Array.isArray(value)) return [];
  const usedIds = new Set<string>();
  return value.flatMap((item) => {
    if (typeof item === "string" && item.trim()) {
      const label = item.trim();
      return [{ id: uniqueId(label, usedIds), label }];
    }
    const rec = asRecord(item);
    if (!rec) return [];
    const label =
      stringField(rec, "label") ??
      stringField(rec, "value") ??
      stringField(rec, "text") ??
      stringField(rec, "id");
    if (!label) return [];
    const description = stringField(rec, "description") ?? stringField(rec, "detail");
    return [
      {
        id: uniqueId(
          stringField(rec, "id") ??
            stringField(rec, "optionId") ??
            stringField(rec, "value") ??
            label,
          usedIds,
        ),
        label,
        ...(description ? { description } : {}),
      },
    ];
  });
}

function customAllowed(
  rec: Record<string, unknown>,
  options: UserQuestionOption[],
): boolean {
  if (typeof rec.custom === "boolean") return rec.custom;
  if (typeof rec.allowCustom === "boolean") return rec.allowCustom;
  if (options.some(isOtherOption)) return true;
  // Some options carry stable ids; others add Other in the UI.
  if (stringField(rec, "prompt") && !stringField(rec, "question")) return false;
  return true;
}

function uniqueId(seed: string, used: Set<string>): string {
  const base = seed.trim() || "option";
  let next = base;
  let n = 2;
  while (used.has(next)) {
    next = `${base}:${n}`;
    n += 1;
  }
  used.add(next);
  return next;
}

function firstArray(...values: unknown[]): unknown[] {
  for (const value of values) {
    if (Array.isArray(value)) return value;
  }
  return [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function stringField(
  rec: Record<string, unknown> | null | undefined,
  key: string,
): string | undefined {
  if (!rec) return undefined;
  const value = rec[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** What a settled question tool call keeps for later review in the transcript. */
export type SettledQuestion = {
  questions: UserQuestion[];
  outcome: "answered" | "skipped" | "unknown";
  /**
   * What the user picked, per question id: option ids, option labels, or raw
   * free-text answers, exactly as the harness reported them.
   */
  answers?: Record<string, string[]>;
  /** The tool's output text when it did not map onto the questions asked. */
  raw?: string;
  /** What got picked, in order, for showing without the question text. */
  choices?: string[];
};

/**
 * Rebuilds what a settled question call asked and got answered, from the call's
 * input (the questions) and its output. Harnesses report answers in several
 * shapes — positional arrays (OpenCode writes one entry per question),
 * per-question records, and key→values maps — so the readers fall back towards
 * the plain output text when none of them fit.
 */
export function settledQuestion(
  questions: UserQuestion[],
  output: unknown,
): SettledQuestion | undefined {
  if (questions.length === 0) return undefined;
  const raw =
    typeof output === "string" && output.trim() ? output.trim() : undefined;
  const matches = mapAnswerShape(questions, readAnswerJson(output));
  if (matches) {
    const answered = questions.some(
      (question) => (matches[question.id]?.length ?? 0) > 0,
    );
    return {
      questions,
      outcome: answered ? "answered" : "skipped",
      ...(answered
        ? {
            answers: matches,
            choices: questions.flatMap((question) => matches[question.id] ?? []),
          }
        : {}),
    };
  }
  const answeredFromText = parseAnsweredPairs(raw);
  if (answeredFromText) {
    return answeredByPairs(questions, answeredFromText);
  }
  if (raw && /\bskipped\b|declined to answer|no answer/i.test(raw)) {
    return { questions, outcome: "skipped", raw };
  }
  return {
    questions,
    outcome: "unknown",
    ...(raw ? { raw } : {}),
  };
}

/** Resolves an answer value back to its option: ids and labels both count. */
export function questionOptionByValue(
  question: UserQuestion,
  value: string,
): UserQuestionOption | undefined {
  const probe = value.trim().toLowerCase();
  if (!probe) return undefined;
  return question.options.find(
    (option) =>
      option.id.trim().toLowerCase() === probe ||
      option.label.trim().toLowerCase() === probe,
  );
}

function normalized(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function unescapeQuoted(text: string): string {
  return text.replace(/\\(.)/g, (_, char: string) => {
    if (char === "n") return "\n";
    if (char === "t") return "\t";
    if (char === "r") return "\r";
    return char;
  });
}

/**
 * The OpenCode question tool reports plain prose, e.g.
 * `User has answered your questions: "Format?"="Fast". You can now continue...`.
 * Pull out `"question"="answer"` pairs in order; nothing else about the line is
 * trusted.
 */
function parseAnsweredPairs(raw?: string): Array<[string, string]> | undefined {
  if (!raw) return undefined;
  const match = /answered your questions:\s*/i.exec(raw);
  if (!match) return undefined;
  const tail = raw.slice(match.index + match[0].length);
  const pairs: Array<[string, string]> = [];
  const pattern = /"((?:\\.|[^"\\])*)"\s*=\s*"((?:\\.|[^"\\])*)"/g;
  let hit: RegExpExecArray | null;
  while ((hit = pattern.exec(tail)) !== null) {
    pairs.push([unescapeQuoted(hit[1]), unescapeQuoted(hit[2])]);
  }
  return pairs.length ? pairs : undefined;
}

/** Attach the answered pairs to their questions by text or by position. */
function answeredByPairs(
  questions: UserQuestion[],
  pairs: Array<[string, string]>,
): SettledQuestion {
  const answers: Record<string, string[]> = {};
  const used = new Set<number>();
  for (const [questionText, answer] of pairs) {
    const norm = normalized(questionText);
    let index = questions.findIndex(
      (question, i) =>
        !used.has(i) &&
        (normalized(question.prompt) === norm ||
          normalized(question.header ?? "") === norm),
    );
    if (index < 0) index = questions.findIndex((_, i) => !used.has(i));
    if (index < 0) continue;
    used.add(index);
    answers[questions[index].id] = [
      ...(answers[questions[index].id] ?? []),
      answer,
    ];
  }
  return {
    questions,
    outcome: "answered",
    answers,
    choices: pairs.map(([, answer]) => answer),
  };
}

function readAnswerJson(output: unknown): unknown {
  if (typeof output !== "string") return output;
  const text = output.trim();
  if (!text || (text[0] !== "[" && text[0] !== "{")) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function mapAnswerShape(
  questions: UserQuestion[],
  parsed: unknown,
): Record<string, string[]> | undefined {
  if (Array.isArray(parsed)) {
    // Positional arrays with one entry per question (OpenCode form replies).
    if (
      parsed.some((item) => Array.isArray(item)) &&
      parsed.every(
        (item) => item == null || typeof item === "string" || Array.isArray(item),
      )
    ) {
      const matches: Record<string, string[]> = {};
      parsed
        .slice(0, questions.length)
        .forEach((entry, index) => {
          const values = answerValues(entry);
          if (values.length > 0) matches[questions[index].id] = values;
        });
      return matches;
    }
    // A flat values array answers a single question at most.
    if (
      questions.length === 1 &&
      parsed.every((item) => item != null && typeof item !== "object")
    ) {
      const values = answerValues(parsed);
      return values.length > 0 ? { [questions[0].id]: values } : {};
    }
    // Per-question records.
    const records = parsed.map(asRecord).filter((rec) => rec !== null) as Record<
      string,
      unknown
    >[];
    if (records.length > 0) {
      const matches: Record<string, string[]> = {};
      records.forEach((rec, index) => {
        const question = recordQuestion(questions, rec, index);
        const values = answerValues(
          rec.answers ?? rec.selected ?? rec.values ?? rec.choice ?? rec.answer,
        );
        if (question && values.length > 0) matches[question.id] = values;
      });
      return matches;
    }
    return undefined;
  }
  const rec = asRecord(parsed);
  if (!rec) return undefined;
  // Some providers report an answer batch as `{ answers: [{ id, selected, custom? }] }`.
  // The ids name the questions; the selected values arrive as labels.
  if (rec.pending === true) return undefined;
  if (Array.isArray(rec.answers) && rec.answers.some((item) => asRecord(item))) {
    const matches: Record<string, string[]> = {};
    rec.answers.forEach((item, index) => {
      const answer = asRecord(item);
      if (!answer) return;
      const question = recordQuestion(questions, answer, index);
      const values = answerValues(
        answer.selected ?? answer.answers ?? answer.values ?? answer.choice ?? answer.answer,
      );
      const custom = stringField(answer, "custom");
      if (custom && !values.includes(custom)) values.push(custom);
      if (question && values.length > 0) matches[question.id] = values;
    });
    return matches;
  }
  const matches: Record<string, string[]> = {};
  Object.keys(rec).forEach((key, index) => {
    const question =
      questions.find((item) => ciEq(item.id, key)) ??
      questions.find(
        (item) =>
          ciEq(item.prompt, key) || ciEq(item.header, key),
      ) ??
      questions[index];
    const values = answerValues(rec[key]);
    if (question && values.length > 0) matches[question.id] = values;
  });
  return matches;
}

function recordQuestion(
  questions: UserQuestion[],
  rec: Record<string, unknown>,
  index: number,
): UserQuestion | undefined {
  const asked =
    stringField(rec, "id") ??
    stringField(rec, "question") ??
    stringField(rec, "prompt") ??
    stringField(rec, "header");
  if (asked === undefined) return questions[index];
  return (
    questions.find((item) => ciEq(item.id, asked)) ??
    questions.find(
      (item) => ciEq(item.prompt, asked) || ciEq(item.header, asked),
    ) ??
    questions[index]
  );
}

function answerValues(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [value];
  return list.flatMap((item) => {
    if (item == null) return [];
    if (typeof item === "string") return item.trim() ? [item.trim()] : [];
    if (typeof item === "number" || typeof item === "boolean")
      return [String(item)];
    const rec = asRecord(item);
    if (rec) {
      const text =
        stringField(rec, "label") ??
        stringField(rec, "value") ??
        stringField(rec, "id") ??
        stringField(rec, "answer") ??
        stringField(rec, "text") ??
        stringField(rec, "custom") ??
        stringField(rec, "other");
      return text ? [text] : [];
    }
    return [];
  });
}

function ciEq(a?: string, b?: string): boolean {
  return (
    a !== undefined &&
    b !== undefined &&
    a.trim().toLowerCase() === b.trim().toLowerCase()
  );
}
