/** Structural subset of the file-open callback used by the search results. */
export type SearchOpenFile = (
  path: string,
  navigation?: { line: number; column?: number },
  options?: { exact?: boolean; pin?: boolean },
) => void;
