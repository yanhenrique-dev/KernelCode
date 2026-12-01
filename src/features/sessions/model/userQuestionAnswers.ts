/** Completeness, reply construction and display labels for question answers. */

import { isCustomSelection } from "./userQuestionOptions";
import type { UserQuestion, UserQuestionReply } from "./userQuestionTypes";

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
      !selected?.length ||
      selected.some((id) => isCustomSelection(question, id));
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
