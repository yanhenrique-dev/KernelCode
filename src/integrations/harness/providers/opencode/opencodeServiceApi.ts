import type { SavedPermission } from "../../core/types";
import { resolveOpenCodeBinary } from "../../core/child";
import {
  OpenCodeClient,
  type OpenCodeCommand,
  type OpenCodeConfigEntry,
  type OpenCodeMcpServer,
  type OpenCodeMessage,
  type OpenCodePlugin,
  type OpenCodeShell,
  type OpenCodeSkill,
} from "./opencodeClient";
import { resolveOpenCodeV2Service } from "./opencodeService";

async function serviceClient(cwd: string): Promise<OpenCodeClient> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, cwd);
  return new OpenCodeClient(service.url, cwd);
}

/**
 * The config the server reads for a directory: the config directories first,
 * then the documents that override them.
 */
export async function listOpenCodeConfig(input: {
  cwd: string;
}): Promise<OpenCodeConfigEntry[]> {
  return (await serviceClient(input.cwd)).getConfig();
}

/** The shell commands still running for a directory. */
export async function listOpenCodeShells(input: {
  cwd: string;
}): Promise<OpenCodeShell[]> {
  return (await serviceClient(input.cwd)).listShells();
}

/** One shell command, including its exit status once it finished. */
export async function getOpenCodeShell(input: {
  cwd: string;
  id: string;
}): Promise<OpenCodeShell> {
  return (await serviceClient(input.cwd)).getShell(input.id);
}

/**
 * The newest messages of a session, returned oldest first so transcript
 * readers can walk forward. Browser panels poll this while a turn runs; a
 * full-history read would page through the entire session on every tick.
 */
export async function listRecentOpenCodeSessionMessages(input: {
  cwd: string;
  sessionId: string;
  limit?: number;
}): Promise<OpenCodeMessage[]> {
  const client = await serviceClient(input.cwd);
  const messages = await client.getMessages(input.sessionId, {
    order: "desc",
    maxMessages: input.limit ?? 200,
  });
  return messages.reverse();
}

/** Stops a running shell command the agent left behind. */
export async function stopOpenCodeShell(input: {
  cwd: string;
  id: string;
}): Promise<void> {
  await (await serviceClient(input.cwd)).deleteShell(input.id);
}

/** The output a shell captured, from an absolute cursor. */
export async function readOpenCodeShellOutput(input: {
  cwd: string;
  id: string;
  cursor?: number;
  limit?: number;
}): Promise<{ output: string; cursor: number; truncated: boolean }> {
  return (await serviceClient(input.cwd)).shellOutput(input.id, {
    cursor: input.cursor,
    limit: input.limit,
  });
}

/** The skills the server registered for a directory. */
export async function listOpenCodeSkills(input: {
  cwd: string;
}): Promise<OpenCodeSkill[]> {
  return (await serviceClient(input.cwd)).listSkills();
}

/** The MCP servers the server resolved for a directory and their state. */
export async function listOpenCodeMcp(input: {
  cwd: string;
}): Promise<OpenCodeMcpServer[]> {
  return (await serviceClient(input.cwd)).listMcp();
}

/** The slash commands the server resolves for a directory. */
export async function listOpenCodeCommands(input: {
  cwd: string;
}): Promise<OpenCodeCommand[]> {
  return (await serviceClient(input.cwd)).listCommands();
}

/** The plugins the server loaded for a directory. */
export async function listOpenCodePlugins(input: {
  cwd: string;
}): Promise<OpenCodePlugin[]> {
  return (await serviceClient(input.cwd)).listPlugins();
}

/** Ask the server whether a plugin has a newer version. */
export async function checkOpenCodePluginUpdates(input: {
  cwd: string;
  target?: string;
}): Promise<OpenCodePlugin[]> {
  return (await serviceClient(input.cwd)).checkPluginUpdates(input.target);
}

/** Update the named plugins. */
export async function updateOpenCodePlugins(input: {
  cwd: string;
  targets: string[];
}): Promise<void> {
  if (input.targets.length === 0) return;
  await (await serviceClient(input.cwd)).updatePlugins(input.targets);
}

/**
 * The permission rules the server stores for "allow always" answers. They
 * live on the service, so the list is read from there.
 */
export async function listOpenCodeSavedPermissions(input: {
  cwd: string;
}): Promise<SavedPermission[]> {
  return (await serviceClient(input.cwd)).listSavedPermissions();
}

/** Drop one stored permission rule. */
export async function deleteOpenCodeSavedPermission(input: {
  cwd: string;
  id: string;
}): Promise<void> {
  const id = input.id.trim();
  if (!id) return;
  await (await serviceClient(input.cwd)).deleteSavedPermission(id);
}
