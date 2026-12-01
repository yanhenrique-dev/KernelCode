import type { UnifiedLine } from "../model/unifiedDiff";

/** Stable callbacks the row renderer can hold while the parent re-renders. */
export type DiffActions = {
  toggle: (id: string) => void;
  stage: (id: string) => void;
  discard: (id: string) => void;
  stageHunk: (id: string, pos: number) => void;
  comment: (path: string, line: UnifiedLine, anchor: DOMRect) => void;
};
