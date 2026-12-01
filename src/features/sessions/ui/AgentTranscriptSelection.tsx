import type { TranscriptSelection } from "../model/transcriptSelection";
import { TranscriptSelectionMenu } from "./TranscriptSelectionMenu";

/** The floating actions for a response the reader selected. */
export function AgentTranscriptSelection({
  selection,
  onAddToChat,
  onSaveSelectionNote,
  onDismiss,
}: {
  selection: TranscriptSelection | null;
  onAddToChat?: (text: string) => void;
  onSaveSelectionNote?: (text: string) => void | Promise<void>;
  onDismiss: () => void;
}) {
  if (!onAddToChat && !onSaveSelectionNote) return null;
  return (
    <TranscriptSelectionMenu
      selection={selection}
      onAddToChat={onAddToChat}
      onAddToNotes={onSaveSelectionNote}
      onDismiss={onDismiss}
    />
  );
}
