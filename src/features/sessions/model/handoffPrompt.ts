import { limitSection } from "../../../shared/lib/jsonText";
import { stripGoalSections } from "./handoffBrief";
import { HARNESS_TITLE, type HarnessId } from "./session";

const REQUEST_LIMIT = 1_500;

export function buildOutgoingHandoffPrompt(userRequest: string): string {
  const request = userRequest.trim() || "(no text)";
  return `The user is switching to another coding agent. Their new message will be sent separately — do not repeat it, and do not add a Goal heading.

<user_request>
${limitSection(request, REQUEST_LIMIT)}
</user_request>

Write a short recap of this conversation so the next agent can continue. Under 120 words. Plain markdown. No title card. No greeting. Do not paste the whole transcript.

Rules:
- Use only this conversation.
- Do not run git, do not inspect the working tree, do not read files, do not call tools.
- Mention files only if this chat edited them.
- If the chat was a greeting or has no task yet, say that in one sentence. Do not invent work from uncommitted repo files.

Include only sections that have session-specific content:
- Session so far (a few bullets, not a transcript)
- Files edited in this session
- Suggested next step`;
}

export function wrapHandoffPrompt(
  brief: string,
  from: HarnessId,
  userText: string,
  earlierRequests: string[] = [],
): string {
  const fromTitle = HARNESS_TITLE[from];
  const request = userText.trim();
  const body = stripGoalSections(brief);
  const earlier = earlierRequests.map((text) => text.trim()).filter(Boolean);
  const earlierBlock =
    earlier.length > 0
      ? `\n\nAfter the switch, before this message, the user also sent:\n\n${earlier.join("\n\n")}`
      : "";
  const lead = `You are continuing an existing conversation handed off from ${fromTitle}. This is not a new session. Do not say you have no prior context.\n\n${request}${earlierBlock}`;
  if (!body) {
    return `${lead}\n\nContinue from a ${fromTitle} session. Do not invent prior work.`;
  }
  return `${lead}

Prior conversation from ${fromTitle} — this is the thread you are joining, not optional background:

<handoff>
${body}
</handoff>`;
}
