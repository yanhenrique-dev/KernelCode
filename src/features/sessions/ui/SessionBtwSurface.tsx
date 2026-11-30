import { BtwSheet, type BtwConversation } from "./BtwSheet";
import type { useComposerDockMotion } from "./useComposerDockMotion";

type Props = {
  btw: BtwConversation;
  workCwd: string;
  visible: boolean;
  dockMotion: ReturnType<typeof useComposerDockMotion>;
  onSaveNote?: (text: string) => void | Promise<void>;
  onOpenFile: (path: string) => void;
  onOpenDiff: (
    path?: string,
    session?: { sessionId: string; cwd: string },
  ) => void;
};

/** The `/btw` side conversation, layered over the session's composer. */
export function SessionBtwSurface({
  btw,
  workCwd,
  visible,
  dockMotion,
  onSaveNote,
  onOpenFile,
  onOpenDiff,
}: Props) {
  return (
    <BtwSheet
      btw={btw}
      cwd={workCwd}
      visible={visible}
      origin={() =>
        dockMotion.dockedRef.current?.querySelector<HTMLElement>(
          "[data-composer-box]",
        ) ?? null
      }
      onSaveNote={onSaveNote}
      onOpenFile={onOpenFile}
      onOpenDiff={onOpenDiff}
    />
  );
}
