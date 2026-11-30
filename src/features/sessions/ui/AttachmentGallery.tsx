import { useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { Attachment } from "../model/session";
import { AttachmentTile } from "./AttachmentTile";

type Props = {
  attachments: Attachment[];
  /** Ids the latest duplicate paste hit, pulsed on their tiles. */
  flaggedIds?: string[];
  /** Bumped on every duplicate paste, so the pulse restarts. */
  flagToken?: number;
  onRemove: (id: string) => void;
};

/**
 * The gallery shows four tiles. When the draft holds more, the fourth slot
 * becomes a `+N` button that expands the rest in place, so a clipped image
 * can still be reviewed or removed.
 */
const VISIBLE_LIMIT = 4;

export function AttachmentGallery({
  attachments,
  flaggedIds = [],
  flagToken = 0,
  onRemove,
}: Props) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const clipped = !expanded && attachments.length > VISIBLE_LIMIT;
  const visible = clipped ? VISIBLE_LIMIT - 1 : attachments.length;
  const hidden = attachments.length - visible;

  return (
    <div
      data-composer-attachments
      className="flex flex-wrap items-center gap-1.5 px-3 pt-2.5"
    >
      {attachments.map((file, index) => (
        <AttachmentTile
          key={file.id}
          attachment={file}
          // Option C trades the name row for a bigger image. A file has no
          // image to trade for, so it keeps the compact tile with name and size.
          variant={file.kind === "image" ? "gallery" : "compact"}
          // The overflow stays mounted but out of layout, so a paste that
          // overflows the strip still counts and keeps its preview alive.
          hidden={index >= visible}
          flagged={flaggedIds.includes(file.id)}
          flagToken={flagToken}
          onRemove={() => onRemove(file.id)}
        />
      ))}
      {hidden > 0 ? (
        <button
          type="button"
          data-attachment-more={hidden}
          title={t("composer.attach_more", { count: hidden })}
          aria-label={t("composer.attach_more", { count: hidden })}
          onClick={() => setExpanded(true)}
          className="grid h-[60px] w-[84px] shrink-0 place-items-center rounded-lg border border-dashed border-content/20 bg-content/[0.02] font-mono text-[11px] text-content/55 transition-colors hover:border-content/35 hover:text-content/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          +{hidden}
        </button>
      ) : null}
    </div>
  );
}
