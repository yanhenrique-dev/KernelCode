import {
  buildBranchNamePrompt,
  buildCommitMessagePrompt,
  buildPrContentPrompt,
  formatCommitMessage,
  parseBranchName,
  parseCommitMessage,
  parsePrContent,
  type PrContent,
} from "../../../features/source-control/model/gitText";
import {
  buildThreadTitlePrompt,
  parseGeneratedSessionTitle,
  type GeneratedSessionTitle,
} from "../../../features/sessions/model/sessionTitle";
import {
  gitRangeContext,
  gitStagedContext,
} from "../../../platform/tauri/fs";
import { harnessMessage } from "./messages";

import { logDebug } from "../../../shared/lib/log";

/** One provider-neutral request for a single, tool-free text answer. */
export type HarnessTextGenerator = (input: {
  cwd: string;
  prompt: string;
  timeoutMs: number;
  signal?: AbortSignal;
}) => Promise<string>;

const GIT_TIMEOUT_MS = 90_000;
const TITLE_TIMEOUT_MS = 45_000;

/**
 * The prompts and parsers for KernelCode's own AI text live in `features/`
 * because the interface owns their wording. This module is the harness-agnostic
 * half: it reads the Git/title context, asks a provider for one answer, and
 * turns that answer into the shape the caller stores. Each adapter supplies
 * only the transport that produces the text.
 */
export async function generateCommitMessageWith(
  generate: HarnessTextGenerator,
  cwd: string,
  signal?: AbortSignal,
  paths?: readonly string[],
): Promise<string> {
  signal?.throwIfAborted();
  const context = await gitStagedContext(cwd, paths);
  signal?.throwIfAborted();
  const output = await generate({
    cwd,
    prompt: buildCommitMessagePrompt({
      branch: context.branch,
      stagedSummary: context.summary,
      stagedPatch: context.patch,
    }),
    timeoutMs: GIT_TIMEOUT_MS,
    signal,
  });
  const parsed = parseCommitMessage(output);
  if (parsed) return formatCommitMessage(parsed);
  const snippet = output.trim().replace(/\s+/g, " ").slice(0, 240);
  throw new Error(
    snippet
      ? harnessMessage("harness.commit_message_failed_model", { snippet })
      : harnessMessage("harness.commit_message_failed"),
  );
}

export async function generatePrContentWith(
  generate: HarnessTextGenerator,
  cwd: string,
): Promise<(PrContent & { base: string; head: string }) | null> {
  const range = await gitRangeContext(cwd);
  let parsed: PrContent | null = null;
  try {
    const output = await generate({
      cwd,
      prompt: buildPrContentPrompt({
        baseBranch: range.base,
        headBranch: range.head,
        commitSummary: range.commitSummary,
        diffSummary: range.diffSummary,
        diffPatch: range.diffPatch,
      }),
      timeoutMs: GIT_TIMEOUT_MS,
    });
    parsed = parsePrContent(output);
  } catch (error) {
    logDebug("pr content", error);
  }
  const title =
    parsed?.title ||
    range.commitSummary.split(/\r?\n/)[0]?.trim() ||
    `Update ${range.head}`;
  return {
    title,
    body: parsed?.body || range.commitSummary.trim(),
    base: range.base,
    head: range.head,
  };
}

export async function generateBranchNameWith(
  generate: HarnessTextGenerator,
  cwd: string,
  message: string,
): Promise<string | null> {
  try {
    const output = await generate({
      cwd,
      prompt: buildBranchNamePrompt(message),
      timeoutMs: GIT_TIMEOUT_MS,
    });
    return parseBranchName(output);
  } catch (error) {
    logDebug("branch name", error);
    return null;
  }
}

export async function generateSessionTitleWith(
  generate: HarnessTextGenerator,
  input: {
    cwd: string;
    message: string;
  },
): Promise<GeneratedSessionTitle | null> {
  try {
    const output = await generate({
      cwd: input.cwd,
      prompt: buildThreadTitlePrompt(input.message),
      timeoutMs: TITLE_TIMEOUT_MS,
    });
    return parseGeneratedSessionTitle(output, input.message);
  } catch (error) {
    logDebug("session title", error);
    return null;
  }
}
