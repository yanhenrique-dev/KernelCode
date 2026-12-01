import type { ToolPreviewLine } from "../../../features/sessions/model/session";
import { contentBlocks, firstChange } from "./previewPath";
import {
  MAX_PREVIEW_LINES,
  asRecord,
  capLine,
  coerceString,
  looksLikePath,
  normalizePath,
  textField,
} from "./previewValues";

export function extractDiff(content: unknown): {
  path?: string;
  oldText?: string;
  newText?: string;
  lines?: ToolPreviewLine[];
  additions?: number;
  deletions?: number;
} | undefined {
  for (const block of contentBlocks(content)) {
    const type = (coerceString(block.type) ?? "").toLowerCase();
    if (type !== "diff") continue;
    const change = firstChange(block);
    const path =
      coerceString(block.path) ??
      (change ? coerceString(change.path) : undefined);
    const patch = asRecord(block.patch);
    const patchText = coerceString(patch?.text) ?? coerceString(block.patch);
    if (patchText && /^(diff --git|@@ )/.test(patchText.trim())) {
      const parsed = parseGitPatch(patchText);
      return {
        path: parsed.path ?? path ?? undefined,
        lines: parsed.lines,
        additions: parsed.additions,
        deletions: parsed.deletions,
      };
    }
    return {
      path: path ?? undefined,
      oldText: textField(block.oldText) ?? textField(block.old_text),
      newText: textField(block.newText) ?? textField(block.new_text),
    };
  }
  return undefined;
}

function parseGitPatch(text: string): {
  path?: string;
  lines: ToolPreviewLine[];
  additions: number;
  deletions: number;
} {
  const plus = text.match(/^\+\+\+\s+(?:b\/)?(.+)$/m);
  const git = text.match(/^diff --git\s+\S+\s+(\S+)/m);
  let path = (plus?.[1] ?? git?.[1])?.replace(/^b\//, "").trim();
  if (path === "/dev/null") path = undefined;

  const hunks: ToolPreviewLine[] = [];
  let additions = 0;
  let deletions = 0;
  let newNum = 0;
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const header = line.match(/^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)/);
    if (header) {
      newNum = Number(header[2]);
      continue;
    }
    if (
      line.startsWith("diff ") ||
      line.startsWith("index ") ||
      line.startsWith("--- ") ||
      line.startsWith("+++ ")
    ) {
      continue;
    }
    if (line.startsWith("+")) {
      additions += 1;
      hunks.push({ number: newNum, kind: "add", text: line.slice(1) });
      newNum += 1;
    } else if (line.startsWith("-")) {
      deletions += 1;
      hunks.push({ number: newNum, kind: "del", text: line.slice(1) });
    } else if (line.startsWith("\\")) {
      continue;
    } else {
      const body = line.startsWith(" ") ? line.slice(1) : line;
      hunks.push({ number: newNum, kind: "context", text: body });
      newNum += 1;
    }
  }

  const first = hunks.findIndex((line) => line.kind !== "context");
  const start = Math.max(0, first === -1 ? 0 : first - 1);
  return {
    path: path && looksLikePath(path) ? normalizePath(path) : path,
    lines: hunks.slice(start, start + MAX_PREVIEW_LINES).map((line) => ({
      ...line,
      text: capLine(line.text),
    })),
    additions,
    deletions,
  };
}

export function compactDiff(
  oldText: string | undefined,
  newText: string,
): { lines: ToolPreviewLine[]; additions: number; deletions: number } {
  const oldLines = textLines(oldText ?? "");
  const newLines = textLines(newText);
  const hunks =
    oldText == null || oldText === ""
      ? newLines.map((text, index) => ({
          number: index + 1,
          kind: "add" as const,
          text,
        }))
      : greedyDiff(oldLines, newLines);

  const additions = hunks.filter((line) => line.kind === "add").length;
  const deletions = hunks.filter((line) => line.kind === "del").length;
  const first = hunks.findIndex((line) => line.kind !== "context");
  const start = Math.max(0, first === -1 ? 0 : first - 1);
  return {
    lines: hunks.slice(start, start + MAX_PREVIEW_LINES).map((line) => ({
      ...line,
      text: capLine(line.text),
    })),
    additions,
    deletions,
  };
}

export function textLines(text: string): string[] {
  if (!text) return [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function greedyDiff(
  oldLines: string[],
  newLines: string[],
): ToolPreviewLine[] {
  const out: ToolPreviewLine[] = [];
  let i = 0;
  let j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (
      i < oldLines.length &&
      j < newLines.length &&
      oldLines[i] === newLines[j]
    ) {
      out.push({ number: j + 1, kind: "context", text: oldLines[i] });
      i += 1;
      j += 1;
      continue;
    }
    const sync = findSync(oldLines, newLines, i, j, 8);
    if (sync) {
      while (i < sync.i) {
        out.push({ number: i + 1, kind: "del", text: oldLines[i] });
        i += 1;
      }
      while (j < sync.j) {
        out.push({ number: j + 1, kind: "add", text: newLines[j] });
        j += 1;
      }
      continue;
    }
    if (i < oldLines.length) {
      out.push({ number: i + 1, kind: "del", text: oldLines[i] });
      i += 1;
    } else {
      out.push({ number: j + 1, kind: "add", text: newLines[j] });
      j += 1;
    }
  }
  return out;
}

function findSync(
  oldLines: string[],
  newLines: string[],
  i: number,
  j: number,
  window: number,
): { i: number; j: number } | null {
  for (let di = 0; di <= window; di += 1) {
    for (let dj = 0; dj <= window; dj += 1) {
      if (di === 0 && dj === 0) continue;
      const oi = i + di;
      const nj = j + dj;
      if (
        oi < oldLines.length &&
        nj < newLines.length &&
        oldLines[oi] === newLines[nj]
      ) {
        return { i: oi, j: nj };
      }
    }
  }
  return null;
}
