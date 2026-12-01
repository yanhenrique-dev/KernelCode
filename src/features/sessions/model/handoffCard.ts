import { tr } from "./localeText";
import type { HandoffComposerCard } from "./handoffTypes";
import type { HarnessId, SecondOpinionMeta } from "./session";

export const HANDOFF_TITLE = tr("card.handoff.title");

export function buildHandoffComposerCard(input: {
  from: HarnessId;
  to: HarnessId;
  brief: string;
  userRequest: string;
  files: string[];
}): HandoffComposerCard {
  const request = input.userRequest.replace(/\s+/g, " ").trim();
  return {
    from: input.from,
    to: input.to,
    brief: input.brief,
    ...(request ? { request: request.slice(0, 240) } : {}),
    ...(input.files.length > 0 ? { files: input.files.length } : {}),
  };
}

export function handoffTurnCard(card: HandoffComposerCard): SecondOpinionMeta {
  return {
    from: card.from,
    to: card.to,
    kind: "handoff",
    ...(card.request ? { request: card.request } : {}),
    ...(card.files != null && card.files > 0 ? { files: card.files } : {}),
  };
}
