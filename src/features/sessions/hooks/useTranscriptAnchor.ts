import { useSyncExternalStore } from "react";
import {
  loadTranscriptAnchor,
  subscribeTranscriptAnchor,
  TRANSCRIPT_ANCHOR_DEFAULT,
} from "../../settings/model/appearance";

/** Reads the prompt-to-top preference from the shared flag store. */
export function useTranscriptAnchor(): boolean {
  return useSyncExternalStore(
    subscribeTranscriptAnchor,
    loadTranscriptAnchor,
    () => TRANSCRIPT_ANCHOR_DEFAULT,
  );
}
