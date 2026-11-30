import { useEffect, useRef, useState } from "react";

import { useLocale } from "../../../shared/lib/locale";
import { formatClockTime } from "./TranscriptTurnStatus";

type Options = {
  busy: boolean | undefined;
  modelName: string | null | undefined;
  agentName: string | undefined;
};

/**
 * A turn that finishes while the reader is elsewhere should still reach a
 * screen reader. The log container cannot carry the announcement on the
 * virtual path (scrolling mounts turns), so completion gets its own text.
 */
export function useReplyAnnouncement({
  busy,
  modelName,
  agentName,
}: Options) {
  const { t } = useLocale();
  const [announcement, setAnnouncement] = useState("");
  const announcedBusy = useRef(!!busy);

  useEffect(() => {
    const was = announcedBusy.current;
    announcedBusy.current = !!busy;
    if (!was || busy) return;
    setAnnouncement(
      t("transcript.reply_ready", {
        name: modelName ?? agentName ?? "OpenCode",
        time: formatClockTime(Date.now()),
      }),
    );
  }, [busy, modelName, agentName, t]);

  return announcement;
}
