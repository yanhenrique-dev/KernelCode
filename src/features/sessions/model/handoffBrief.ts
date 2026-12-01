import { isEditTool } from "../../../integrations/harness/core/preview";
import { compactCiRepairContext } from "../../inbox/model/ciRepair";
import { limitSection } from "../../../shared/lib/jsonText";
import { editedFilePath, isEditedFileBlock } from "./editedFiles";
import type { Block, Session } from "./session";

const USER_LINE_LIMIT = 240;
const ASSISTANT_LIMIT = 500;
const PLAN_LIMIT = 400;
const BRIEF_LIMIT = 1_800;
const MAX_PRIOR_USERS = 2;
const MIN_AGENT_BRIEF = 40;

export function chooseHandoffBrief(
  agentText: string,
  session: Session,
  request?: string,
): string {
  const agent = stripGoalSections(agentText);
  const fallback = handoffParts(session, request, session.cwd);
  return formatHandoffBrief(
    agent.length >= MIN_AGENT_BRIEF ? agent : stripGoalSections(fallback.brief),
    fallback.ciContext,
  );
}

export function hasSessionEdits(session: Session): boolean {
  return session.blocks.some((block) =>
    isEditTool(
      block.tool?.kind,
      block.text || block.tool?.title,
      block.tool?.preview,
    ),
  );
}

export function shouldAskOutgoingAgent(session: Session): boolean {
  if (session.usageLimit || session.pendingSwitch?.skipOutgoingRecap)
    return false;
  const liveId =
    session.pendingSwitch?.fromProviderSessionId ?? session.providerSessionId;
  return !!liveId && hasSessionEdits(session);
}

export function buildDeterministicHandoff(
  session: Session,
  request?: string,
  cwd = session.cwd,
): string {
  const { brief, ciContext } = handoffParts(session, request, cwd);
  return formatHandoffBrief(brief, ciContext);
}

function handoffParts(
  session: Session,
  request: string | undefined,
  cwd: string,
): { brief: string; ciContext: string } {
  const current = request?.trim() ?? "";
  const users: Block[] = [];
  let lastAssistant = "";
  let lastTasks = "";
  let lastPlan = "";
  const files = new Map<string, string>();

  for (const block of session.blocks) {
    if (block.role === "handoff" || block.role === "reasoning") continue;
    if (block.role === "user") {
      users.push(block);
      continue;
    }
    if (block.role === "assistant") {
      const text = block.text.trim();
      if (text) lastAssistant = text;
      continue;
    }
    if (block.role === "plan") {
      const text = block.text.trim();
      if (text) lastPlan = text;
      continue;
    }
    if (block.role === "tasks") {
      const text = block.text.trim();
      if (text) lastTasks = text;
      continue;
    }
    if (isEditedFileBlock(block)) {
      const label = toolHandoffLine(block, cwd);
      if (label) files.set(label.toLowerCase(), label);
    }
  }

  const priorAll =
    current && users[users.length - 1]?.text.trim() === current
      ? users.slice(0, -1)
      : users;
  // The new request is sent separately and must not erase the prior turn's CI data.
  const ciContext = priorAll[priorAll.length - 1]?.ciContext ?? "";
  const priorTexts = priorAll.map((block) => block.text.trim()).filter(Boolean);
  const omitted = Math.max(0, priorTexts.length - MAX_PRIOR_USERS);
  const prior = priorTexts.slice(-MAX_PRIOR_USERS);

  const sections: string[] = [];
  if (omitted > 0 || prior.length > 0 || lastAssistant) {
    const lines = [
      omitted > 0 ? `(${omitted} earlier messages omitted)` : "",
      ...prior.map((text) =>
        `User: ${oneLine(limitSection(text, USER_LINE_LIMIT))}`,
      ),
      lastAssistant
        ? `Assistant: ${oneLine(limitSection(lastAssistant, ASSISTANT_LIMIT))}`
        : "",
    ].filter(Boolean);
    if (lines.length > 0) {
      sections.push(`## Session so far\n${lines.join("\n")}`);
    }
  }
  if (files.size > 0) {
    sections.push(
      `## Files edited in this session\n${[...files.values()]
        .slice(0, 40)
        .map((line) => `- ${line}`)
        .join("\n")}`,
    );
  }
  if (lastPlan) {
    sections.push(`## Plan\n${limitSection(lastPlan, PLAN_LIMIT)}`);
  }
  if (lastTasks) {
    sections.push(`## Current tasks\n${limitSection(lastTasks, PLAN_LIMIT)}`);
  }

  return { brief: sections.join("\n\n").trim(), ciContext };
}

function formatHandoffBrief(brief: string, ciContext: string): string {
  const recap = limitSection(
    brief,
    ciContext ? BRIEF_LIMIT - 400 : BRIEF_LIMIT,
  );
  if (!ciContext) return recap;
  const header = `${recap ? "\n\n" : ""}## CI context\n`;
  // The budget is soft: only evidence may be cut, never CI instructions or labels.
  return `${recap}${header}${compactCiRepairContext(
    ciContext,
    Math.max(0, BRIEF_LIMIT - recap.length - header.length),
  )}`;
}

function toolHandoffLine(block: Block, cwd?: string): string | undefined {
  const path = editedFilePath(block, cwd);
  const title = (block.text || block.tool?.title || "").trim();
  if (path && title) {
    const lower = title.toLowerCase();
    if (lower.includes(path.toLowerCase())) return title;
    return `${title} (${path})`;
  }
  return path || title || undefined;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Drop a Goal heading so the new message is not duplicated in the recap. */
export function stripGoalSections(markdown: string): string {
  const trimmed = markdown.trim();
  if (!trimmed) return "";
  const withoutHeading = trimmed
    .split(/(?=^#{1,6}\s)/m)
    .filter((chunk) => !/^#{1,6}\s*Goal\b/i.test(chunk.trimStart()))
    .join("")
    .trim();
  return withoutHeading.replace(/^Goal:\s.*(?:\n|$)/im, "").trim();
}
