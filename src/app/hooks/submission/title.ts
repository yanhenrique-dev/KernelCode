import type { Dispatch, RefObject, SetStateAction } from "react";
import type { Attachment, HarnessId, Session } from "../../../features/sessions/model/session";
import {
  canReplaceSessionTitle,
  formatSessionTitle,
} from "../../../features/sessions/model/session";
import { shouldGenerateSessionTitle } from "../../../features/sessions/model/sessionTitle";
import { resolveLinkedWorkItem } from "../../../features/sessions/data/sessionWorkItem";
import { generateHarnessTitle } from "../../../integrations/harness";

export type TitleGenerationInput = {
  sessionId: string;
  harness: HarnessId;
  live: boolean;
  isFirstTurn: boolean;
  placeholderTitle: boolean;
  titleSeed: string;
  refreshTitle: boolean | undefined;
  harnessText: string;
  attachments: Attachment[];
  gen: number;
  turnGen: RefObject<Map<string, number>>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  workCwd: string;
};

/**
 * Ask the provider for a title on the first turn (or on an explicit refresh)
 * and attach any work item the title names. Runs beside the turn, never
 * delaying the send.
 */
export function launchTitleGeneration(input: TitleGenerationInput): void {
  if (
    !input.live ||
    !shouldGenerateSessionTitle(
      input.isFirstTurn,
      input.placeholderTitle,
      input.refreshTitle,
    )
  ) {
    return;
  }
  const { sessionId, harness, gen, turnGen, setSessions, workCwd } = input;
  const titleMessage =
    input.harnessText ||
    input.attachments.map((file) => file.name).join(", ");
  void generateHarnessTitle(harness, {
    sessionId,
    cwd: workCwd,
    message: titleMessage,
  })
    .then(async (generated) => {
      if (
        input.refreshTitle &&
        !input.isFirstTurn &&
        turnGen.current.get(sessionId) !== gen
      ) {
        return;
      }
      const linkedWorkItem = await resolveLinkedWorkItem(
        titleMessage,
        workCwd,
        generated?.workItem ?? null,
      );
      if (!generated && !linkedWorkItem) return;
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== sessionId) return s;
          let next = s;
          if (
            generated &&
            (input.refreshTitle ||
              canReplaceSessionTitle(s.title, s.harness, input.titleSeed))
          ) {
            next = {
              ...next,
              title: formatSessionTitle(s.harness, generated.title),
            };
          }
          if (linkedWorkItem && !next.linkedWorkItem) {
            next = { ...next, linkedWorkItem };
          }
          return next;
        }),
      );
    })
    .catch(() => undefined);
}
