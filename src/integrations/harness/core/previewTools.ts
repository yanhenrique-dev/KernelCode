import type {
  ToolPreview,
  ToolPreviewKind,
} from "../../../features/sessions/model/session";
import {
  coerceString,
  commandField,
  inputRecords,
  isWeakToolTitle,
  looksLikeSkillName,
  skillNameField,
} from "./previewValues";

export function isEditTool(
  kind?: string,
  title?: string,
  preview?: ToolPreview,
): boolean {
  if (preview?.kind === "write") return true;
  const key = kind?.trim().toLowerCase() ?? "";
  if (["edit", "write", "delete", "move"].includes(key)) return true;
  if (key && key !== "other") return false;
  return /^(edit|write|delete|update)\b/i.test(title?.trim() ?? "");
}

export function isReadTool(
  kind?: string,
  title?: string,
  preview?: ToolPreview,
): boolean {
  if (preview?.kind === "read") return true;
  const key = kind?.trim().toLowerCase() ?? "";
  if (key === "read") return true;
  if (key && key !== "other") return false;
  return /^read\b/i.test(title?.trim() ?? "");
}

export function isSearchTool(
  kind?: string,
  title?: string,
  preview?: ToolPreview,
): boolean {
  if (preview?.kind === "search") return true;
  const key = kind?.trim().toLowerCase() ?? "";
  if (key === "search") return true;
  if (key && key !== "other") return false;
  return /^(find|search|grep|glob)\b/i.test(title?.trim() ?? "");
}

export function isFileTool(
  kind?: string,
  title?: string,
  preview?: ToolPreview,
): boolean {
  return (
    isReadTool(kind, title, preview) || isEditTool(kind, title, preview)
  );
}

export function isExecuteTool(kind?: string, title?: string): boolean {
  const key = kind?.trim().toLowerCase() ?? "";
  if (key === "execute" || key === "shell" || key === "bash") return true;
  if (key && key !== "other") return false;
  return /^(bash|shell|run(?:ning)?(?:\s+command)?)\b/i.test(
    title?.trim() ?? "",
  );
}

/** The argv / script a shell tool is about to run, if the harness sent it. */
export function extractShellCommand(...values: unknown[]): string | undefined {
  for (const raw of inputRecords(...values)) {
    for (const key of ["command", "cmd", "script"]) {
      const found = commandField(raw[key]);
      if (found) return found;
    }
  }
  return undefined;
}

/** The skill a Skill tool is invoking, if the harness sent it. */
export function extractSkillName(...values: unknown[]): string | undefined {
  for (const raw of inputRecords(...values)) {
    for (const key of ["skill", "skill_name", "skillName", "skill_id", "skillId"]) {
      const found = skillNameField(raw[key]);
      if (found) return found;
    }
    const named = skillNameField(raw.name);
    if (named && looksLikeSkillName(named)) return named;
  }
  return undefined;
}

/**
 * OpenCode's `skill` tool sends the skill as `{ id: "<name>" }`, while other
 * harnesses use `skill`/`skill_name`. Read `id` only when the tool really is a
 * skill, so an unrelated tool that happens to carry an id stays untouched.
 */
export function extractToolSkillName(
  toolName: string,
  ...values: unknown[]
): string | undefined {
  const named = extractSkillName(...values);
  if (named) return named;
  if (!isSkillTool(toolName)) return undefined;
  for (const raw of inputRecords(...values)) {
    const id = skillNameField(raw.id);
    if (id && looksLikeSkillName(id)) return id;
  }
  return undefined;
}

export function isSkillTool(kind?: string, title?: string): boolean {
  const key = kind?.trim().toLowerCase() ?? "";
  if (key === "skill" || key === "skills") return true;
  if (key && key !== "other") return false;
  return /^skill\b/i.test(title?.trim() ?? "");
}

/** Delegation tool names shared by the provider adapters. */
export function isAgentToolName(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return (
    normalized === "agent" ||
    normalized === "task" ||
    normalized === "subagent"
  );
}

export function isAgentTool(kind?: string, title?: string): boolean {
  const key = kind?.trim().toLowerCase() ?? "";
  if (key === "agent" || key === "task" || key === "subagent") return true;
  if (key && key !== "other") return false;
  return /^(agent|task|subagent)\b/i.test(title?.trim() ?? "");
}

/** The subagent type a provider put on the call input, raw. */
export function agentInputType(
  input: Record<string, unknown>,
): string | undefined {
  return (
    coerceString(input.subagent_type) ??
    coerceString(input.subagentType) ??
    coerceString(input.agent_type) ??
    coerceString(input.agentType) ??
    coerceString(input.agent)
  );
}

/** Human label for a spawned subagent: the agent's description, else its type. */
export function agentToolTitle(
  input: Record<string, unknown>,
  fallback = "Subagent",
): string {
  const description = coerceString(input.description)?.trim();
  if (description) return description;
  const task = coerceString(input.task)?.trim();
  if (task) return task;
  const type = agentInputType(input);
  if (type) {
    const label = formatAgentType(type);
    return /subagent/i.test(label) ? label : `${label} subagent`;
  }
  if (
    fallback &&
    !isAgentToolName(fallback) &&
    !isWeakToolTitle(fallback)
  ) {
    return fallback;
  }
  return "Subagent";
}

export function formatAgentType(value: string): string {
  const text = value.trim().replace(/[_-]+/g, " ");
  if (!text) return "Subagent";
  return text.replace(/\b[a-z]/g, (char) => char.toUpperCase());
}

export function extractSearchQuery(value: unknown): string | undefined {
  const keys = [
    "pattern",
    "query",
    "glob",
    "glob_pattern",
    "globPattern",
    "search_term",
    "searchTerm",
    "regex",
  ];
  for (const raw of inputRecords(value)) {
    for (const key of keys) {
      const found = coerceString(raw[key]);
      if (found) return found;
    }
  }
  return undefined;
}

export function previewKind(
  raw: string,
  title: string | undefined,
  hasDiff: boolean,
  hasPath: boolean,
): ToolPreviewKind {
  switch (raw) {
    case "read":
      return "read";
    case "search":
      return "search";
    case "edit":
    case "write":
    case "delete":
    case "move":
      return "write";
    case "execute":
    case "shell":
      return "shell";
    default:
      if (hasDiff) return "write";
      if (/^(edit|write|delete|update)\b/i.test(title ?? "")) return "write";
      if (/^(find|search|grep|glob)\b/i.test(title ?? "")) return "search";
      if (/^read\b/i.test(title ?? "") || hasPath) return "read";
      return "shell";
  }
}
