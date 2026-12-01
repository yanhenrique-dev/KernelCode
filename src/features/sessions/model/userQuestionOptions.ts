/** How an option id or label is recognised as a choice on a question. */

import {
  CUSTOM_OPTION_ID,
  type UserQuestion,
  type UserQuestionOption,
} from "./userQuestionTypes";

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
