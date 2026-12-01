/**
 * Shared clarifying-question model for every harness that can ask the user.
 *
 * The behavior lives in focused modules: parsing, option identity, answer
 * construction and the settled-call readers. This module keeps the historical
 * import surface stable.
 */

export { CUSTOM_OPTION_ID } from "./userQuestionTypes";
export type {
  SettledQuestion,
  UserQuestion,
  UserQuestionOption,
  UserQuestionPrompt,
  UserQuestionReply,
} from "./userQuestionTypes";

export {
  questionIsComplete,
  questionAnswersComplete,
  buildQuestionReply,
  selectedAnswerLabels,
} from "./userQuestionAnswers";

export {
  isCustomSelection,
  isOtherOption,
  questionOptionByValue,
} from "./userQuestionOptions";

export {
  questionPromptTitle,
  questionsFromUnknown,
} from "./userQuestionParse";

export { settledQuestion } from "./userQuestionSettled";
