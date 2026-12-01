import type {
  Block,
  Session,
  ToolPreview,
} from "../../../features/sessions/model/session";
import { displayPath } from "../../../shared/lib/paths";
import {
  composeToolTitle,
  isFileTool,
  isWeakToolTitle,
  stubFilePreview,
} from "./preview";
import { t as translate, type Translate } from "../../../shared/lib/locale";

const enTranslate: Translate = (key, vars) => translate("en", key, vars);

function lastMatchingBlock(
  blocks: Block[],
  predicate: (block: Block, index: number) => boolean,
): number {
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    if (predicate(blocks[index], index)) return index;
  }
  return -1;
}

function normalizeLabel(value: string): string {
  return value
    .replace(/[→`]/g, "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/\s*·.*$/, "")
    .trim()
    .toLowerCase();
}

const MAX_TOOL_DETAIL_CHARS = 8_000;

function capToolDetail(value: string | undefined): string | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  if (text.length <= MAX_TOOL_DETAIL_CHARS) return text;
  return `${text.slice(0, MAX_TOOL_DETAIL_CHARS)}\n…`;
}

function samePreview(a?: ToolPreview, b?: ToolPreview): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.kind === b.kind &&
    a.path === b.path &&
    a.query === b.query &&
    a.fileName === b.fileName &&
    a.additions === b.additions &&
    a.deletions === b.deletions &&
    a.contentOnly === b.contentOnly &&
    a.startLine === b.startLine &&
    a.output === b.output &&
    a.lines === b.lines
  );
}

function fillPreview(
  preview: ToolPreview | undefined,
  _detail: string | undefined,
  kind?: string,
  title?: string,
): ToolPreview | undefined {
  if (
    preview?.contentOnly ||
    preview?.lines?.some((line) => line.kind === "add" || line.kind === "del")
  ) {
    return preview;
  }
  if (preview) return { ...preview, lines: undefined };
  if (isFileTool(kind, title, preview)) {
    return stubFilePreview(kind, title);
  }
  return undefined;
}

function displayLabel(
  patch: { title?: string; kind?: string },
  prev?: Block,
): string {
  return (
    preferLabel(patch.title, prev?.tool?.title, prev?.text) ||
    kindTitle(patch.kind ?? prev?.tool?.kind)
  );
}

function finalToolLabel(
  session: Session,
  kind: string | undefined,
  title: string | undefined,
  preview?: ToolPreview,
): string {
  const path = preview?.path
    ? displayPath(preview.path, session.cwd)
    : preview?.fileName;
  return (
    composeToolTitle({
      kind,
      title,
      path,
      query: preview?.query,
      previewKind: preview?.kind,
      cwd: session.cwd,
    }) ||
    title?.trim() ||
    kindTitle(kind)
  );
}

function preferLabel(...parts: (string | undefined)[]): string {
  const filled = parts
    .filter((part): part is string => !!part?.trim())
    .map((part) => part.trim())
    .filter((part) => !isCallId(part));
  const strong = filled.filter((part) => !isWeakToolTitle(part));
  const compactStrong = strong.filter((part) => compactLabel(part) === part);
  compactStrong.sort((a, b) => b.length - a.length);
  if (compactStrong[0]) return compactStrong[0];
  // A long command is still more useful than an earlier "Shell" placeholder.
  if (strong[0]) return strong[0];
  const compact = filled.filter((part) => compactLabel(part) === part);
  compact.sort((a, b) => b.length - a.length);
  return compact[0] ?? filled[0] ?? "";
}

function compactLabel(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  const trimmed = value.trim();
  if (trimmed.includes("\n") || trimmed.length > 240) return undefined;
  return trimmed;
}

function kindTitle(kind?: string, tr: Translate = enTranslate): string {
  const key = kind?.trim().toLowerCase() ?? "";
  switch (key) {
    case "read":
      return tr("transcript.verb.read");
    case "edit":
      return tr("transcript.verb.edit");
    case "delete":
      return tr("transcript.verb.delete");
    case "move":
      return tr("transcript.verb.move");
    case "search":
      return tr("transcript.verb.find");
    case "execute":
    case "shell":
    case "bash":
      return "Shell";
    case "skill":
      return "Skill";
    case "agent":
    case "task":
    case "subagent":
      return tr("transcript.verb.subagent");
    case "think":
      return "Think";
    case "fetch":
      return "Fetch";
    case "other":
    case "":
      return tr("transcript.working_cap");
    default:
      return key.replace(/^_/, "").replace(/[_-]+/g, " ");
  }
}

function isCallId(value: string): boolean {
  const text = value.trim();
  return (
    /^(call[-_]?|tool[-_])[a-z0-9_-]+$/i.test(text) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)
  );
}

export {
  capToolDetail,
  displayLabel,
  enTranslate,
  fillPreview,
  finalToolLabel,
  kindTitle,
  lastMatchingBlock,
  normalizeLabel,
  preferLabel,
  samePreview,
};
