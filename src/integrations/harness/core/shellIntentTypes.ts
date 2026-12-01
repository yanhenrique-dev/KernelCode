/** A visual-only label inferred from a bash argv. */
export type ShellIntent = {
  verb: "Read" | "Find" | "List" | "Edit" | "Write";
  path?: string;
  query?: string;
  startLine?: number;
};

/**
 * One stage of a shell pipeline: a readable intent, harmless shell noise, or
 * work the classifier refuses to label.
 */
export type Classified = ShellIntent | "noise" | "opaque";
