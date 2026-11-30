export type EditorCodeSelection = {
  path: string;
  startLine: number;
  endLine: number;
};

/** Turn an editor range into a compact reference the agent can read on demand. */
export function formatEditorSelectionReference({
  path,
  startLine,
  endLine,
}: EditorCodeSelection): string {
  const file = formatFileReference(path);
  const lines =
    startLine === endLine
      ? `line ${startLine}`
      : `lines ${startLine}-${endLine}`;
  return `${file} (${lines})`;
}

function formatFileReference(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  if (isMentionablePath(normalized)) return `@${normalized}`;
  // A quoted fallback must not let a crafted filename reorder or hide its text.
  return `\`${normalized.replace(/[`\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "'")}\``;
}

function isMentionablePath(path: string): boolean {
  if (!path || path.length > 120 || path.startsWith("/")) return false;
  // Match the mention tokenizer: control/format marks (including bidi
  // overrides) would make an `@` token the mention index cannot resolve.
  if (/[\s@\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(path)) return false;
  return path.split("/").every((part) => part && part !== "." && part !== "..");
}
