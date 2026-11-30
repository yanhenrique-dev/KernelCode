import { useSyncExternalStore } from "react";
import {
  loadTranscriptLayout,
  subscribeTranscriptLayout,
  TRANSCRIPT_LAYOUT_DEFAULT,
  type TranscriptLayout,
} from "../../settings/model/appearance";

/**
 * Reads the layout from the store, so another window and the settings page
 * always agree without local copies going stale.
 */
export function useTranscriptLayout(): TranscriptLayout {
  return useSyncExternalStore(
    subscribeTranscriptLayout,
    loadTranscriptLayout,
    () => TRANSCRIPT_LAYOUT_DEFAULT,
  );
}
