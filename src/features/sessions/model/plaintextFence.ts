/**
 * Which grammar a fenced block is highlighted with.
 *
 * Agents label pseudocode, file trees, logs and plain data as `text`. Colouring
 * all of it with the JS grammar made the panel look broken: a path read as a
 * comment and a 64-character hash as a number, so two plaintext blocks of the
 * same message came out in different colours. Only content that actually reads
 * as code gets the fallback; everything else stays plaintext.
 */
const PLAINTEXT_FENCE_LANGUAGES = new Set(["text", "plaintext", "txt", ""]);

const CODE_SIGNALS =
  /(?:^|[\s;({])(?:const|let|var|function|class|interface|type|import|export|return|await|async|new|if|else|for|while|switch|try|catch|throw|def|fn)\b|=>|console\.|require\(|\bnull\b|\bundefined\b/;

/** True when a plaintext fence is really code wearing a plaintext label. */
export function plaintextLooksLikeCode(code: string): boolean {
  const text = code.trim();
  if (!text) return false;
  // A lone path, URL, hash or version is data: no token there is code.
  if (/^[^\s{}()[\]<>"'`;=]+$/.test(text)) return false;
  return CODE_SIGNALS.test(text);
}

/** The language to hand the highlighter for one fence. */
export function highlightLanguageFor(language: string, code: string): string {
  const normalized = language.trim().toLowerCase();
  if (!PLAINTEXT_FENCE_LANGUAGES.has(normalized)) return language;
  if (plaintextLooksLikeCode(code)) return "js";
  // Shiki needs a name; an untagged fence is plaintext, not auto-detect.
  return normalized || "text";
}

/** Whether the fence arrived labelled as plaintext (for the header label). */
export function isPlaintextFence(language: string): boolean {
  return PLAINTEXT_FENCE_LANGUAGES.has(language.trim().toLowerCase());
}
