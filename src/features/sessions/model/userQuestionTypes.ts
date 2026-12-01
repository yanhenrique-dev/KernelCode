/** Shared clarifying-question types for every harness that can ask the user. */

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
