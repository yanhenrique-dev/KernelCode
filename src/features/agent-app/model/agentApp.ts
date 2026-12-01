import { parseCard } from "../../monos/model/monoCards";
import type { Session } from "../../sessions/model/session";
import { handleMemory, handleSoul } from "./agentAppAgentFiles";
import { handleArtifacts, handleNotes } from "./agentAppContent";
import { fields } from "./agentAppFields";
import { handleHabits } from "./agentAppHabits";
import { handleSessionStart } from "./agentAppLaunch";
import {
  handleFolders,
  handleWorktrees,
} from "./agentAppProjects";
import { handleSessions } from "./agentAppSessions";
import type { AgentAppHost } from "./agentAppTypes";

export type {
  AgentAppHost,
  AppSessionListing,
  AppSessionPlacement,
} from "./agentAppTypes";
export { canAccessAgentAppProject } from "./agentAppProjects";
export { notePreview } from "./agentAppContent";

export async function handleAgentApp(
  source: Session,
  requestId: string,
  action: string,
  input: Record<string, unknown>,
  host: AgentAppHost,
): Promise<unknown> {
  fields(action, input);
  if (action.startsWith("artifacts."))
    return handleArtifacts(source, requestId, action, input, host);
  if (action.startsWith("soul."))
    return handleSoul(source, action, input, host);
  if (action.startsWith("memory."))
    return handleMemory(source, action, input, host);
  if (action.startsWith("habits."))
    return handleHabits(source, action, input, host);
  if (action === "chat.card") {
    if (
      !host.postCard ||
      !(host.isMono(source.id) || host.isHabitRun?.(source.id))
    )
      throw new Error("Only a Mono can put cards in its chat");
    const card = parseCard(input);
    host.postCard(source.id, card);
    return {
      posted: card.type,
      note: host.isMono(source.id)
        ? "It shows in the chat where you are in your reply."
        : "It goes out with your report, after its text; if you stay quiet, it is dropped.",
    };
  }
  switch (action) {
    case "models.list":
    case "sessions.list":
    case "sessions.read":
    case "sessions.send":
    case "sessions.draft":
    case "sessions.stop":
    case "sessions.archive":
    case "sessions.delete":
      return handleSessions(source, requestId, action, input, host);
    case "sessions.start":
      return handleSessionStart(source, requestId, input, host);
    case "worktrees.list":
    case "worktrees.create":
      return handleWorktrees(source, action, input, host);
    case "folders.list":
    case "folders.move":
      return handleFolders(source, action, input, host);
    case "notes.list":
    case "notes.read":
    case "notes.write":
      return handleNotes(source, requestId, action, input, host);
  }
}
