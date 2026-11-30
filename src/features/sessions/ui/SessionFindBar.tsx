import type { Session } from "../model/session";
import { TranscriptFind } from "./TranscriptFind";

type Props = {
  session: Session;
  visible: boolean;
  focused: boolean;
  onNavigate: (
    blockId: string | null,
    query?: string,
  ) => boolean | Promise<boolean>;
  onSearch?: (query: string) => Promise<string[]>;
};

/**
 * The transcript find bar, hidden while an Inbox ask owns the pane and moved
 * left when the linked-item notice occupies the right corner.
 */
export function SessionFindBar({
  session,
  visible,
  focused,
  onNavigate,
  onSearch,
}: Props) {
  if (session.inboxAsk) return null;
  return (
    <TranscriptFind
      blocks={session.blocks}
      visible={visible}
      focused={focused}
      onNavigate={onNavigate}
      onSearch={onSearch}
      side={
        session.linkedWorkItemUpdateCard &&
        session.linkedWorkItemUpdateCard.status !== "loading"
          ? "left"
          : "right"
      }
    />
  );
}
