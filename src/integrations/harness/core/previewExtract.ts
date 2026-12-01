import type {
  ToolPreview,
  ToolPreviewLine,
} from "../../../features/sessions/model/session";
import { compactDiff, extractDiff, textLines } from "./previewDiff";
import { extractPath, firstNumber, locationLine } from "./previewPath";
import { extractSearchQuery, extractShellCommand, previewKind } from "./previewTools";
import {
  MAX_PREVIEW_LINES,
  basename,
  capLine,
  coerceString,
  inputRecords,
  isWeakToolTitle,
  normalizePath,
} from "./previewValues";
import { inferShellIntent } from "./shellIntent";

export function extractToolPreview(
  update: Record<string, unknown>,
  tool: Record<string, unknown>,
): ToolPreview | undefined {
  const title =
    coerceString(update.title) ??
    coerceString(tool.title) ??
    coerceString(update.name) ??
    coerceString(tool.name);
  const rawKind = (
    coerceString(update.kind) ??
    coerceString(tool.kind) ??
    ""
  ).toLowerCase();
  const inputs = inputRecords(
    update.rawInput ?? update.raw_input ?? update.input,
    tool.rawInput ?? tool.raw_input ?? tool.input,
    update.arguments ?? update.args ?? update.params,
    tool.arguments ?? tool.args ?? tool.params,
    update,
    tool,
  );
  const content = update.content ?? tool.content;
  const diff = extractDiff(content);
  const path = extractPath(update, tool, inputs, diff?.path);
  const startLine =
    locationLine(update.locations ?? update.location) ??
    locationLine(tool.locations ?? tool.location) ??
    firstNumber(inputs, "line") ??
    firstNumber(inputs, "offset");
  const kind = previewKind(rawKind, title, !!diff, !!path);
  const query = extractSearchQuery(inputs);

  if (
    kind === "search" ||
    (query &&
      kind !== "write" &&
      rawKind !== "read" &&
      !/^read\b/i.test(title ?? ""))
  ) {
    return {
      kind: "search",
      title,
      query,
    };
  }

  if (kind === "shell") return shellPreview(title, update, tool);

  const fileName = path ? basename(path) : undefined;

  if (kind === "write" && diff) {
    if (diff.lines?.length) {
      return {
        kind: "write",
        title,
        path,
        fileName,
        startLine,
        additions: diff.additions,
        deletions: diff.deletions,
        lines: diff.lines,
      };
    }
    if (diff.oldText != null || diff.newText) {
      const built = compactDiff(diff.oldText, diff.newText ?? "");
      return {
        kind: "write",
        title,
        path,
        fileName,
        startLine,
        ...built,
      };
    }
  }

  if (kind === "write") {
    for (const input of inputs) {
      for (const [oldKey, newKey] of [
        ["old_string", "new_string"],
        ["oldText", "newText"],
        ["old_text", "new_text"],
        ["oldString", "newString"],
      ]) {
        const before = input[oldKey];
        const after = input[newKey];
        if (typeof before !== "string" || typeof after !== "string") continue;
        const built = compactDiff(before, after);
        return {
          kind,
          title,
          path,
          fileName,
          ...built,
          // Replacement strings are excerpts, not the file from line one.
          lines: built.lines.map(({ kind, text }) => ({ kind, text })),
        };
      }
      if (
        typeof input.content === "string" &&
        (rawKind === "write" || /^write\b/i.test(title ?? "")) &&
        input !== update &&
        input !== tool
      ) {
        // Write may overwrite an existing file. Without its previous contents
        // these are the written lines, not a claim that every line was added.
        return {
          kind,
          title,
          path,
          fileName,
          contentOnly: true,
          lines: textLines(input.content)
            .slice(0, MAX_PREVIEW_LINES)
            .map((text, index) => ({
              number: index + 1,
              kind: "context",
              text: capLine(text),
            })),
        };
      }
    }
  }

  if (!path && kind !== "read" && kind !== "write") return undefined;

  return {
    kind,
    title,
    path,
    fileName,
    startLine,
  };
}

function shellPreview(
  title: string | undefined,
  update: Record<string, unknown>,
  tool: Record<string, unknown>,
): ToolPreview | undefined {
  const command = extractShellCommand(update, tool);
  const inferred = command ? inferShellIntent(command) : undefined;
  if (!inferred) return undefined;
  const inferredPath = inferred.path ? normalizePath(inferred.path) : undefined;
  if (inferred.verb === "Find" && inferred.query) {
    return {
      kind: "shell",
      title,
      path: inferredPath,
      fileName: inferredPath ? basename(inferredPath) : undefined,
      query: inferred.query,
    };
  }
  if (!inferredPath) return undefined;
  return {
    kind: "shell",
    title,
    path: inferredPath,
    fileName: basename(inferredPath),
    startLine: inferred.startLine,
  };
}

export function stubFilePreview(
  kind?: string,
  title?: string,
): ToolPreview {
  const inferred = previewKind(kind ?? "", title, false, false);
  return {
    kind: inferred === "write" ? "write" : "read",
    title,
  };
}

export function contextLines(
  text: string,
  startLine?: number,
): ToolPreviewLine[] {
  const raw = text.replace(/\r\n/g, "\n").replace(/\s+$/, "").split("\n");
  const start = Math.max(1, startLine ?? 1);
  const from = Math.min(Math.max(0, start - 1), Math.max(0, raw.length - 1));
  return raw.slice(from, from + MAX_PREVIEW_LINES).map((line, index) => ({
    number: from + index + 1,
    kind: "context" as const,
    text: capLine(line),
  }));
}

export function mergeToolPreview(
  next?: ToolPreview,
  prev?: ToolPreview,
): ToolPreview | undefined {
  if (!next) return prev;
  if (!prev) return next;
  return {
    kind: next.kind || prev.kind,
    title: pickStrong(next.title, prev.title),
    path: next.path || prev.path,
    fileName: next.fileName || prev.fileName,
    startLine: next.startLine ?? prev.startLine,
    additions: next.additions ?? prev.additions,
    deletions: next.deletions ?? prev.deletions,
    contentOnly: next.lines ? next.contentOnly : prev.contentOnly,
    query: next.query || prev.query,
    lines:
      next.kind === "read" || next.kind === "search"
        ? undefined
        : next.lines !== undefined
          ? next.lines
          : prev.kind === "read" || prev.kind === "search"
            ? undefined
            : prev.lines,
    output: next.output || prev.output,
  };
}

function pickStrong(
  next?: string,
  prev?: string,
): string | undefined {
  if (next && !isWeakToolTitle(next)) return next;
  if (prev && !isWeakToolTitle(prev)) return prev;
  return next || prev;
}
