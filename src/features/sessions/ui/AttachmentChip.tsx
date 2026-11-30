import { useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { X } from "../../../shared/ui/icons";
import { attachmentPreviewSrc, isAttachmentFolder } from "../model/attachments";
import type { Attachment } from "../model/session";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import { ImageLightbox } from "../../../shared/ui/ImageLightbox";
import { resolveZoomKeybinding } from "../../settings/model/zoomKeybinding";
import { useAttachmentImage } from "./useAttachmentImage";

type Props = {
  attachment: Attachment;
  onRemove?: () => void;
  /** A sent image shown large on its own, like a photo in a messaging app. */
  photo?: boolean;
};

export function AttachmentChip({ attachment, onRemove, photo = false }: Props) {
  const { t } = useLocale();
  const [previewOpen, setPreviewOpen] = useState(false);
  const preview = attachmentPreviewSrc(attachment);
  const { src, failed, onError } = useAttachmentImage(attachment, preview);
  const image = attachment.kind === "image" && preview && !failed;

  return (
    <>
      <div
        className={`group relative flex min-w-0 items-center gap-1.5 rounded-md ${
          image ? "" : "bg-content/10 py-0.5 pl-1 pr-1"
        }`}
        title={attachment.path ?? attachment.name}
      >
        {image ? (
          <button
            type="button"
            aria-label={t("media.open_full_screen", { name: attachment.name })}
            title={t("media.open_full_screen", { name: attachment.name })}
            onClick={(event) => {
              event.stopPropagation();
              setPreviewOpen(true);
            }}
            className={`${photo ? "min-w-0 rounded-2xl" : "shrink-0 rounded-lg"} cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
          >
            <img
              src={src ?? undefined}
              alt=""
              draggable={false}
              onError={onError}
              className={
                photo
                  ? "block max-h-60 max-w-60 rounded-2xl object-cover"
                  : "size-9 rounded-lg object-cover"
              }
            />
          </button>
        ) : (
          <>
            <span className="grid size-5 shrink-0 place-items-center">
              <FileTypeIcon
                name={attachment.name}
                isDir={isAttachmentFolder(attachment)}
                size={16}
              />
            </span>
            <span className="min-w-0 max-w-[140px] truncate text-[11px] leading-none text-content/80">
              {attachment.kind === "image" && failed
              ? t("session.attachment.removed")
              : attachment.name}
            </span>
          </>
        )}
        {onRemove ? (
          <button
            type="button"
            title={t("transcript.remove_short")}
            aria-label={t("composer.attach_remove_aria", { name: attachment.name })}
            onClick={(event) => {
              event.stopPropagation();
              onRemove();
            }}
            className={`grid shrink-0 place-items-center rounded-full text-content/70 hover:bg-content/15 hover:text-content ${
              image
                ? "absolute -right-1 -top-1 size-5 bg-content/20 opacity-100 shadow-sm backdrop-blur-sm"
                : "size-4 text-content/40"
            }`}
          >
            <X aria-hidden className="size-3" strokeWidth={2} />
          </button>
        ) : null}
      </div>
      {image && previewOpen ? (
        <ImageLightbox
          resolveZoom={resolveZoomKeybinding}
          src={src ?? preview ?? ""}
          alt={attachment.name}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}
    </>
  );
}
