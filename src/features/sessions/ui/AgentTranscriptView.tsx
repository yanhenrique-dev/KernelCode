import type { TranscriptSelection } from "../model/transcriptSelection";
import { AgentTranscriptAnnouncement } from "./AgentTranscriptStatus";
import {
  AgentTranscriptTurnList,
  type AgentTranscriptTurnListProps,
} from "./AgentTranscriptTurnList";
import { TranscriptContent } from "./TranscriptChrome";
import { TranscriptLead } from "./TranscriptLead";
import { AgentTranscriptSelection } from "./AgentTranscriptSelection";

type Props = {
  bottomAligned: boolean;
  busy: boolean;
  virtual: boolean;
  label: string;
  announcement: string;
  scrollerRef: (element: HTMLDivElement | null) => void;
  onBackToLatest?: () => void;
  loadEarlierOnScroll: boolean;
  loadingEarlier: boolean;
  loadEarlierError: boolean;
  showEarlier: boolean;
  onLoadEarlier: () => void;
  turnList: AgentTranscriptTurnListProps;
  onAddToChat?: (text: string) => void;
  onSaveSelectionNote?: (text: string) => void | Promise<void>;
  selection: TranscriptSelection | null;
  onDismissSelection: () => void;
};

/** The transcript's scroll container, log frame and selection actions. */
export function AgentTranscriptView({
  bottomAligned,
  busy,
  virtual,
  label,
  announcement,
  scrollerRef,
  onBackToLatest,
  loadEarlierOnScroll,
  loadingEarlier,
  loadEarlierError,
  showEarlier,
  onLoadEarlier,
  turnList,
  onAddToChat,
  onSaveSelectionNote,
  selection,
  onDismissSelection,
}: Props) {
  return (
    <div
      ref={scrollerRef}
      className={`agent-transcript h-full overflow-y-auto overscroll-none [overflow-anchor:none] font-mono text-[13px] leading-5${bottomAligned ? " mono-transcript-fades scrollbar-none" : ""}`}
    >
      <AgentTranscriptAnnouncement announcement={announcement} />
      <TranscriptContent
        bottomAligned={bottomAligned}
        busy={busy}
        virtual={virtual}
        label={label}
      >
        <TranscriptLead
          onBackToLatest={onBackToLatest}
          loadEarlierOnScroll={loadEarlierOnScroll}
          loadingEarlier={loadingEarlier}
          loadEarlierError={loadEarlierError}
          showEarlier={showEarlier}
          onLoadEarlier={onLoadEarlier}
        />
        <AgentTranscriptTurnList {...turnList} />
      </TranscriptContent>
      <AgentTranscriptSelection
        selection={selection}
        onAddToChat={onAddToChat}
        onSaveSelectionNote={onSaveSelectionNote}
        onDismiss={onDismissSelection}
      />
    </div>
  );
}
