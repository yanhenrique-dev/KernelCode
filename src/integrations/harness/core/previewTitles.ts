import type { ToolPreviewKind } from "../../../features/sessions/model/session";
import { displayPath } from "../../../shared/lib/paths";
import { extractToolPreview } from "./previewExtract";
import {
  agentToolTitle,
  extractShellCommand,
  extractToolSkillName,
  isAgentTool,
  isAgentToolName,
  isEditTool,
  isExecuteTool,
  isReadTool,
  isSearchTool,
  isSkillTool,
} from "./previewTools";
import {
  firstLine,
  formatSkillName,
  isWeakToolTitle,
  stripExecutePrefix,
} from "./previewValues";
import {
  formatShellIntent,
  inferShellIntent,
  rewriteReadableTitle,
  unwrapShellCommand,
} from "./shellIntent";

/** Shared title builder used by the harness tool mappers. */
export function titleFromToolInput(
  name: string,
  kind: string,
  input: Record<string, unknown>,
): string {
  if (isAgentToolName(name) || isAgentTool(kind)) {
    return agentToolTitle(input, name);
  }
  const preview = extractToolPreview(
    { title: name, name, kind, rawInput: input, input },
    { title: name, name, kind, rawInput: input },
  );
  return (
    composeToolTitle({
      kind,
      title: name,
      command: extractShellCommand(input),
      skill: extractToolSkillName(name, input),
      path: preview?.path,
      query: preview?.query,
      previewKind: preview?.kind,
    }) || name
  );
}

/** `server_tool` as two readable parts; OpenCode prefixes MCP tools this way. */
function formatMcpToolName(value: string): string {
  const trimmed = value.trim();
  if (/^mcp\s+/i.test(trimmed)) return trimmed;
  if (/^mcp$/i.test(trimmed)) return "MCP";
  const cleaned = trimmed.replace(/^mcp[_:.-]+/i, "");
  const parts = cleaned.split(/_+/).filter(Boolean);
  if (parts.length >= 2) {
    return `MCP ${parts[0]} · ${parts.slice(1).join("_")}`;
  }
  return cleaned ? `MCP ${cleaned}` : "MCP";
}

/** Code Mode namespaces that belong to the host, not to an MCP server. */
const CODE_MODE_HOST_NAMESPACES: Record<string, string> = {
  opencode: "OpenCode",
  browser: "Browser",
};

/**
 * Code Mode runs tool calls inside its `execute` tool, with either syntax:
 * `tools["chrome-devtools"].new_page(...)` or
 * `tools.Roblox_Studio.list_roblox_studios(...)`. Read every call so the row
 * can name the server and tool instead of falling back to the generic Shell
 * title.
 */
export function mcpToolCallsFromCode(
  code: unknown,
): Array<{ server: string; tool: string }> {
  if (typeof code !== "string") return [];
  const calls: Array<{ server: string; tool: string }> = [];
  const seen = new Set<string>();
  const add = (server?: string, tool?: string): void => {
    const name = server?.trim();
    const member = tool?.replace(/\s+/g, "").trim();
    if (!name || !member) return;
    const key = `${name}\0${member}`;
    if (seen.has(key)) return;
    seen.add(key);
    calls.push({ server: name, tool: member });
  };
  const bracket =
    /tools\s*\[\s*["'`]([^"'`]+)["'`]\s*\]\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*["'`]([^"'`]+)["'`]\s*\])/g;
  for (const match of code.matchAll(bracket)) {
    add(match[1], match[2] ?? match[3]);
  }
  const dotted =
    /tools\s*\.\s*([A-Za-z_$][\w$]*)\s*\.\s*((?:[A-Za-z_$][\w$]*)(?:\s*\.\s*[A-Za-z_$][\w$]*)*)/g;
  for (const match of code.matchAll(dotted)) {
    add(match[1], match[2]);
  }
  return calls;
}

/**
 * The first MCP call in the snippet. Host namespaces such as `opencode` and
 * `browser` are ignored: a helper call must not hide the server the agent
 * actually reached for.
 */
export function mcpToolCallFromCode(
  code: unknown,
): { server: string; tool: string } | undefined {
  return mcpToolCallsFromCode(code).find(
    (call) => !(call.server.toLowerCase() in CODE_MODE_HOST_NAMESPACES),
  );
}

export function formatMcpCall(server: string, tool: string): string {
  return `MCP ${server} · ${tool}`;
}

/**
 * Label for a Code Mode `execute` row. MCP calls win over host helpers; a
 * snippet that only drives host tools is named after the host, and a snippet
 * that only searches the tool catalog becomes a Find row. Anything else keeps
 * the provider's own title.
 */
export function codeToolCallFromCode(
  code: unknown,
): { kind: "mcp" | "other" | "search"; title: string } | undefined {
  const calls = mcpToolCallsFromCode(code);
  const mcp = calls.filter(
    (call) => !(call.server.toLowerCase() in CODE_MODE_HOST_NAMESPACES),
  );
  if (mcp.length > 0) {
    const [first] = mcp;
    const extra = mcp.length - 1;
    return {
      kind: "mcp",
      title: `${formatMcpCall(first.server, first.tool)}${extra > 0 ? ` +${extra}` : ""}`,
    };
  }
  if (calls.length > 0) {
    const [first] = calls;
    const host =
      CODE_MODE_HOST_NAMESPACES[first.server.toLowerCase()] ?? first.server;
    const extra = calls.length - 1;
    return {
      kind: "other",
      title: `${host} · ${first.tool}${extra > 0 ? ` +${extra}` : ""}`,
    };
  }
  const query = searchQueryFromCode(code);
  return query ? { kind: "search", title: `Find ${query}` } : undefined;
}

/** The first `search({ query: "..." })` argument in a Code Mode snippet. */
function searchQueryFromCode(code: unknown): string | undefined {
  if (typeof code !== "string") return undefined;
  const match = code.match(
    /\bsearch\s*\(\s*\{[\s\S]{0,400}?\bquery\s*:\s*["'`]([^"'`]{1,60})["'`]/,
  );
  return match?.[1]?.trim() || undefined;
}

export function composeToolTitle(opts: {
  kind?: string;
  title?: string;
  path?: string;
  query?: string;
  command?: string;
  skill?: string;
  previewKind?: ToolPreviewKind;
  cwd?: string;
}): string {
  const kind = opts.kind?.trim().toLowerCase() ?? "";
  const title = opts.title?.trim() ?? "";
  const path = opts.path?.trim();
  const query = opts.query?.trim();
  const previewKind = opts.previewKind;
  const command = opts.command?.trim();
  const skill = formatSkillName(opts.skill);

  if (isAgentTool(kind, title)) {
    const rest = title.replace(/^(agent|task|subagent)\b\s*/i, "").trim();
    if (rest && !isWeakToolTitle(rest)) return rest;
    return "Subagent";
  }

  if (
    isSkillTool(kind, title) ||
    (skill &&
      !isExecuteTool(kind, title) &&
      !isReadTool(kind, title) &&
      !isSearchTool(kind, title) &&
      !isEditTool(kind, title, undefined))
  ) {
    if (skill) return `Skill ${skill}`;
    const rest = title.replace(/^skill\b\s*/i, "").trim();
    if (rest && !isWeakToolTitle(rest)) {
      return `Skill ${formatSkillName(rest) || rest}`;
    }
    return "Skill";
  }

  // OpenCode namespaces MCP tools as `<server>_<tool>`. Keep both parts:
  // the native shell/edit heuristics must not collapse them into "Shell".
  if (kind === "mcp") {
    return formatMcpToolName(title || "tool");
  }

  // Shell rows are one line. The command has to live in the title itself:
  // some providers already do this, while others labeled the row "Bash" and
  // hid the argv in detail the activity stack never shows.
  if (previewKind === "shell" || isExecuteTool(kind, title)) {
    const rewritten = rewriteReadableTitle(title, path, query);
    if (rewritten) return rewritten;
    const script = unwrapShellCommand(command || stripExecutePrefix(title));
    const inferred = inferShellIntent(script);
    if (inferred) {
      const inferredPath =
        path ||
        (inferred.path
          ? displayPath(inferred.path, opts.cwd)
          : undefined);
      const readable = formatShellIntent(inferred, inferredPath, query);
      if (readable) return readable;
    }
    if (command) return firstLine(script);
    const rest = firstLine(script);
    if (rest && !isWeakToolTitle(rest)) return rest;
    if (title && !isWeakToolTitle(title)) return title;
    return "Shell";
  }

  // A title that already names a different action is finished; re-prefixing it
  // with "Read" produces nonsense like "Read List ." when only a stale
  // read-shaped preview is pulling us into the branch below.
  if (!path && /^(list|write|edit|run|delete|move|fetch)\s+\S/i.test(title)) {
    return title;
  }

  if (previewKind === "read" || isReadTool(kind, title)) {
    if (path) return `Read ${path}`;
    // \b keeps "Reading" from being sliced into "Read ing".
    const rest = title.replace(/^read(?:ing)?(?:\s+file)?\b\s*/i, "").trim();
    if (rest && !isWeakToolTitle(rest)) return `Read ${rest}`;
    return "Read";
  }

  if (previewKind === "search" || isSearchTool(kind, title)) {
    const q =
      query ||
      title.replace(/^(?:find|search|grep|glob)(?:ing)?\b\s*/i, "").trim();
    if (q && !isWeakToolTitle(q)) return `Find ${q}`;
    return "Find";
  }

  return title;
}
