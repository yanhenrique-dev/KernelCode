/** Preview size limits shared by the extractor and the diff builders. */
export const MAX_PREVIEW_LINES = 6;
export const MAX_LINE_CHARS = 120;

export function asRecord(
  value: unknown,
): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

export function parseRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    const text = value.trim();
    if (!text.startsWith("{") && !text.startsWith("[")) return {};
    try {
      return parseRecord(JSON.parse(text));
    } catch {
      return {};
    }
  }
  return asRecord(value) ?? {};
}

/** Flatten the nested argument bags ACP agents stuff under args/input/rawInput. */
export function inputRecords(...values: unknown[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const seen = new Set<object>();
  const add = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const item of value) add(item);
      return;
    }
    const rec = parseRecord(value);
    if (Object.keys(rec).length === 0 || seen.has(rec)) return;
    seen.add(rec);
    out.push(rec);
    add(rec.arguments);
    add(rec.args);
    add(rec.params);
    add(rec.input);
    add(rec.rawInput);
    add(rec.raw_input);
  };
  for (const value of values) add(value);
  return out;
}

export function coerceString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  const rec = asRecord(value);
  if (!rec) return undefined;
  return (
    coerceString(rec.path) ??
    coerceString(rec.text) ??
    coerceString(rec.uri) ??
    coerceString(rec.value)
  );
}

export function numberField(
  rec: Record<string, unknown>,
  key: string,
): number | undefined {
  const value = rec[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    return Number(value.trim());
  }
  return undefined;
}

export function textField(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function capLine(text: string): string {
  if (text.length <= MAX_LINE_CHARS) return text;
  return `${text.slice(0, MAX_LINE_CHARS - 1)}…`;
}

export function normalizePath(path: string): string {
  if (path.startsWith("file://")) {
    try {
      return decodeURIComponent(path.slice("file://".length));
    } catch {
      return path.slice("file://".length);
    }
  }
  return path;
}

export function basename(path: string): string {
  const trimmed = path.replace(/[/\\]+$/, "") || path;
  const parts = trimmed.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] ?? trimmed;
}

export function isWeakToolTitle(value: string): boolean {
  return /^(tool|shell|bash|execute|command|skill|read|edit|search|find|grep|glob|fetch|other|write|delete|move|think|run|list|working|reading|editing|searching|writing|running|listing|fetching|thinking|deleting|moving|mcp:\s*tool|read file|edit file|write file|run command|ran command|unnamed)$/i.test(
    value.trim(),
  );
}

export function looksLikeToolPath(value: string): boolean {
  const text = value.trim();
  if (!text || text.length > 400 || /[\n\r]/.test(text)) return false;
  if (isWeakToolTitle(text)) return false;
  if (/^(\/\/|\/\*|\*)/.test(text)) return false;
  if (/^https?:/i.test(text)) return false;
  return looksLikePath(text);
}

export function looksLikePath(value: string): boolean {
  const text = value.trim();
  return (
    looksLikeAbsPath(text) ||
    (text.includes("/") && !/^(\/\/|\/\*)/.test(text)) ||
    /\.[a-z0-9]{1,8}$/i.test(text)
  );
}

export function looksLikeAbsPath(value: string): boolean {
  const text = value.trim();
  if (text.startsWith("file://")) return true;
  if (/^(\/\/|\/\*)/.test(text)) return false;
  if (text.startsWith("/")) return /\/[^/\s]/.test(text) && text.length < 512;
  return /^[A-Za-z]:[\\/]/.test(text);
}

export function commandField(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => typeof item === "string")
  ) {
    const joined = value.join(" ").trim();
    if (joined) return joined;
  }
  return undefined;
}

export function firstLine(value: string | undefined): string {
  const text = value?.trim() ?? "";
  if (!text) return "";
  return text.split(/\r?\n/)[0]?.trim() ?? "";
}

export function stripExecutePrefix(title: string): string {
  return title.replace(/^(?:bash|shell|execute)\s*[:-]\s+/i, "").trim();
}

export function skillNameField(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const text = value.trim().replace(/^\/+/, "");
  if (!text || isWeakToolTitle(text) || text.length > 80 || /[\n\r]/.test(text)) {
    return undefined;
  }
  return text;
}

export function looksLikeSkillName(value: string): boolean {
  const text = value.trim().replace(/^\/+/, "");
  if (!text) return false;
  if (text.includes("/") || text.includes("\\")) return false;
  if (/\.[a-z0-9]{1,8}$/i.test(text)) return false;
  return /^[a-zA-Z][\w.-]*$/.test(text);
}

export function formatSkillName(value: string | undefined): string {
  const text = value?.trim().replace(/^\/+/, "") ?? "";
  return text ? `/${text}` : "";
}
