import {
  asRecord,
  coerceString,
  looksLikeToolPath,
  normalizePath,
  numberField,
} from "./previewValues";

export function extractPath(
  update: Record<string, unknown>,
  tool: Record<string, unknown>,
  inputs: Record<string, unknown>[],
  diffPath?: string,
): string | undefined {
  return (
    locationPath(update.locations ?? update.location) ??
    locationPath(tool.locations ?? tool.location) ??
    firstInputPath(inputs) ??
    diffPath ??
    contentPath(update.content ?? tool.content) ??
    findPathInUnknown(update, 0) ??
    findPathInUnknown(tool, 0) ??
    pathFromTitle(
      coerceString(update.title) ?? coerceString(tool.title),
    )
  );
}

function firstInputPath(
  inputs: Record<string, unknown>[],
): string | undefined {
  for (const raw of inputs) {
    const found = inputPath(raw);
    if (found) return found;
  }
  return undefined;
}

export function firstNumber(
  inputs: Record<string, unknown>[],
  key: string,
): number | undefined {
  for (const raw of inputs) {
    const found = numberField(raw, key);
    if (found) return found;
  }
  return undefined;
}

function inputPath(rawInput: Record<string, unknown>): string | undefined {
  const keys = [
    "path",
    "filePath",
    "file_path",
    "targetFile",
    "target_file",
    "relative_workspace_path",
    "relativeWorkspacePath",
    "uri",
    "file",
    "absolutePath",
  ];
  for (const key of keys) {
    const value = coerceString(rawInput[key]);
    if (value && looksLikeToolPath(value)) return normalizePath(value);
  }
  return undefined;
}

function pathFromTitle(title?: string): string | undefined {
  if (!title) return undefined;
  const match = title.match(
    /^(?:Read|Edit|Write|Delete|Update)\s+(?:file\s+)?(.+)$/i,
  );
  const rest = match?.[1]?.trim();
  if (!rest) return undefined;
  return looksLikeToolPath(rest) ? rest : undefined;
}

function locationPath(locations: unknown): string | undefined {
  const items = Array.isArray(locations)
    ? locations
    : locations
      ? [locations]
      : [];
  for (const item of items) {
    if (typeof item === "string" && looksLikeToolPath(item)) {
      return normalizePath(item);
    }
    const rec = asRecord(item);
    const path =
      rec &&
      (coerceString(rec.path) ??
        coerceString(rec.filePath) ??
        coerceString(rec.uri) ??
        coerceString(rec.file));
    if (path && looksLikeToolPath(path)) return normalizePath(path);
  }
  return undefined;
}

export function locationLine(locations: unknown): number | undefined {
  const items = Array.isArray(locations)
    ? locations
    : locations
      ? [locations]
      : [];
  for (const item of items) {
    const rec = asRecord(item);
    const line = rec && numberField(rec, "line");
    if (line && line > 0) return line;
  }
  return undefined;
}

function contentPath(content: unknown): string | undefined {
  for (const block of contentBlocks(content)) {
    const path = coerceString(block.path);
    if (path && looksLikeToolPath(path)) return normalizePath(path);
    const change = firstChange(block);
    const changePath = change && coerceString(change.path);
    if (changePath && looksLikeToolPath(changePath)) return normalizePath(changePath);
  }
  return undefined;
}

export function contentBlocks(content: unknown): Record<string, unknown>[] {
  if (Array.isArray(content)) {
    return content.flatMap((item) => {
      const rec = asRecord(item);
      if (!rec) return [];
      const nested = asRecord(rec.content);
      return nested ? [nested, rec] : [rec];
    });
  }
  const rec = asRecord(content);
  if (!rec) return [];
  const nested = asRecord(rec.content);
  return nested ? [nested, rec] : [rec];
}

export function firstChange(
  block: Record<string, unknown>,
): Record<string, unknown> | null {
  if (!Array.isArray(block.changes) || block.changes.length === 0) return null;
  return asRecord(block.changes[0]);
}

function findPathInUnknown(value: unknown, depth: number): string | undefined {
  if (depth > 4 || value == null) return undefined;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return undefined;
    if (text.startsWith("{") || text.startsWith("[")) {
      try {
        return findPathInUnknown(JSON.parse(text), depth + 1);
      } catch {
        return undefined;
      }
    }
    return looksLikeToolPath(text) ? normalizePath(text) : undefined;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findPathInUnknown(item, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  const rec = asRecord(value);
  if (!rec) return undefined;
  const skip = new Set([
    "toolCallId",
    "tool_call_id",
    "sessionUpdate",
    "status",
    "kind",
    "title",
    "content",
    "text",
    "rawOutput",
    "raw_output",
    "output",
    "result",
    "cwd",
    "workingDirectory",
    "working_directory",
  ]);
  for (const [key, nested] of Object.entries(rec)) {
    if (skip.has(key)) continue;
    const found = findPathInUnknown(nested, depth + 1);
    if (found) return found;
  }
  return undefined;
}
