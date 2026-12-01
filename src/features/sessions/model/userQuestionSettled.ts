/** Rebuilds what a settled question call asked and got answered. */

import { asRecord, ciEq, stringField } from "./userQuestionShared";
import type { SettledQuestion, UserQuestion } from "./userQuestionTypes";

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
