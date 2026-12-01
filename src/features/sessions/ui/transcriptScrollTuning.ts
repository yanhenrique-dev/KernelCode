import type { RefObject } from "react";

import type { Block } from "../model/session";

export const WHEEL_HOLD_MS = 150;
/**
 * A fractional scroll offset (webview zoom, subpixel layout) can leave the
 * real end a little over one pixel away. Stay below the 2px manual-scroll
 * contract: 2px from the end is still reading, 1.5px is the end.
 */
export const AT_END_TOLERANCE_PX = 1.5;
/** Quiet time after the last input or scroll before reconciling the pin. */
export const REST_RECONCILE_MS = 200;

/**
 * The jump affordance belongs to a transcript that can scroll and whose
 * reader is past the end tolerance.
 */
export function showsJumpAffordance(
  el: HTMLElement,
  distance: number,
): boolean {
  return el.scrollHeight > el.clientHeight && distance > AT_END_TOLERANCE_PX;
}

export type TranscriptScrollOptions = {
  visible: boolean;
  bottomAligned: boolean;
  blocks: Block[];
  busy?: boolean;
  lastUserId?: string;
  onJumpToBottomChange?: (show: boolean) => void;
  onJumpToBottomReady?: (jump: () => void) => void;
  onScrollerChange?: (element: HTMLDivElement | null) => void;
  scheduleHistoryTrim: () => void;
  cancelHistoryTrim: () => void;
  refreshChatMotion: RefObject<(() => void) | null>;
  /** Shared with the prompt-rise effect, which reads it during render. */
  wasVisible: RefObject<boolean>;
  transcriptLayout: string;
  promptAnchor: boolean;
  anchorTurn: boolean;
  managed?: boolean;
};
