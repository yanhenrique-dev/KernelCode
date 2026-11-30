import type { RefObject } from "react";

import {
  TranscriptJumpToBottom,
  type useTranscriptJumpVisibility,
} from "./TranscriptJumpToBottom";

type Props = {
  visibility: ReturnType<typeof useTranscriptJumpVisibility>;
  viewingOlderPage: boolean;
  showLatest: () => void;
  jumpToBottomRef: RefObject<(() => void) | null>;
};

/** Jumps to the live end, leaving a Mono's older page first. */
export function SessionJumpToBottom({
  visibility,
  viewingOlderPage,
  showLatest,
  jumpToBottomRef,
}: Props) {
  return (
    <TranscriptJumpToBottom
      visibility={visibility}
      onJump={() => {
        if (viewingOlderPage) {
          showLatest();
          requestAnimationFrame(() => jumpToBottomRef.current?.());
        } else jumpToBottomRef.current?.();
      }}
    />
  );
}
