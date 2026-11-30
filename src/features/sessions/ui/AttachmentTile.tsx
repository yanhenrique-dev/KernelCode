import { useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { X } from "../../../shared/ui/icons";
import { ImageLightbox } from "../../../shared/ui/ImageLightbox";
import { resolveZoomKeybinding } from "../../settings/model/zoomKeybinding";
import { formatFileSize } from "../../files/model/filePreview";
import { attachmentPreviewSrc, isAttachmentFolder } from "../model/attachments";
import { useAttachmentImage } from "./useAttachmentImage";
import type { Attachment } from "../model/session";
import "./AttachmentTile.css";

type Props = {
  attachment: Attachment;
  onRemove?: () => void;
  /**
   * `compact` is the 36px file row. `gallery` is the 84×60 screenshot tile,
   * where the image itself is the content and the name lives on the tooltip
   * and on the hover strip.
   */
  variant?: "compact" | "gallery";
  /**
   * Overflows the strip without leaving the DOM: the collapsed gallery keeps
   * the tile mounted (so its preview survives) but out of layout.
   */
  hidden?: boolean;
  /** The attachment duplicates something already on the strip. */
  flagged?: boolean;
  /** Bumped on every new duplicate paste, so the pulse restarts. */
  flagToken?: number;
};

type Tone = {
  /** Short label shown inside the badge. */
  label: string;
  /** Badge background and text. */
  className: string;
};

const CODE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".rs",
  ".go",
  ".py",
  ".rb",
  ".java",
  ".kt",
  ".swift",
  ".c",
  ".h",
  ".cpp",
  ".hpp",
  ".cs",
  ".php",
  ".scala",
  ".sh",
  ".bash",
  ".zsh",
  ".fish",
  ".vue",
  ".svelte",
]);

const ARCHIVE_EXTENSIONS = new Set([
  ".zip",
  ".tar",
  ".gz",
  ".tgz",
  ".bz2",
  ".xz",
  ".7z",
  ".rar",
]);

const TEXT_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".rst",
  ".csv",
  ".tsv",
  ".json",
  ".jsonl",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".conf",
  ".log",
  ".xml",
  ".html",
  ".css",
]);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return "";
  return name.slice(dot).toLowerCase();
}

/** Category tone for the badge. The extension wins over the mime type. */
function attachmentTone(attachment: Attachment): Tone {
  if (isAttachmentFolder(attachment)) {
    return { label: "DIR", className: "bg-content/10 text-content/60" };
  }
  const extension = extensionOf(attachment.name);
  if (attachment.kind === "image") {
    return { label: "IMG", className: "bg-emerald-500/10 text-emerald-400" };
  }
  if (attachment.kind === "audio") {
    return { label: "AUD", className: "bg-violet-500/10 text-violet-400" };
  }
  if (attachment.mimeType === "application/pdf" || extension === ".pdf") {
    return { label: "PDF", className: "bg-red-500/10 text-red-400" };
  }
  if (ARCHIVE_EXTENSIONS.has(extension)) {
    return { label: "ZIP", className: "bg-amber-500/10 text-amber-400" };
  }
  if (CODE_EXTENSIONS.has(extension)) {
    return { label: "</>", className: "bg-accent/10 text-accent" };
  }
  if (TEXT_EXTENSIONS.has(extension)) {
    return { label: "DOC", className: "bg-sky-500/10 text-sky-400" };
  }
  return {
    label: extension.replace(".", "").slice(0, 3).toUpperCase() || "FILE",
    className: "bg-content/10 text-content/60",
  };
}

export function AttachmentTile({
  attachment,
  onRemove,
  variant = "compact",
  hidden = false,
  flagged = false,
  flagToken = 0,
}: Props) {
  const { t } = useLocale();
  const [previewOpen, setPreviewOpen] = useState(false);
  const preview = attachmentPreviewSrc(attachment);
  const { src, failed, onError } = useAttachmentImage(attachment, preview);
  const image = attachment.kind === "image" && preview && !failed;
  const tone = attachmentTone(attachment);
  const type = extensionOf(attachment.name).replace(".", "").toUpperCase();

  const lightbox =
    image && previewOpen ? (
      <ImageLightbox
        resolveZoom={resolveZoomKeybinding}
        src={src ?? preview ?? ""}
        alt={attachment.name}
        onClose={() => setPreviewOpen(false)}
      />
    ) : null;

  if (variant === "gallery") {
    return (
      <>
        <div
          data-attachment-variant="gallery"
          className={`group attachment-tile relative h-[60px] w-[84px] shrink-0 rounded-lg border border-content/10 bg-content/[0.04] transition-colors hover:border-content/20${hidden ? " hidden" : ""}`}
          title={`${attachment.name} · ${formatFileSize(attachment.size)}`}
        >
          {flagged ? (
            <span
              key={flagToken}
              data-attachment-flagged=""
              className="attachment-tile-flag"
            />
          ) : null}
          {image ? (
            <button
              type="button"
              aria-label={t("media.open_full_screen", {
                name: attachment.name,
              })}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.stopPropagation();
                setPreviewOpen(true);
              }}
              className="absolute inset-0 overflow-hidden rounded-[7px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {/* The gallery tile is the glance: cropping to 84×60 keeps the
                  screenshot readable without opening the lightbox. */}
              <img
                src={src ?? undefined}
                alt=""
                draggable={false}
                onError={onError}
                className="size-full object-cover"
              />
            </button>
          ) : (
            <span className="absolute inset-0 grid place-items-center">
              <span
                className={`grid size-7 place-items-center rounded-md font-mono text-[9px] font-bold ${tone.className}`}
              >
                {tone.label}
              </span>
            </span>
          )}
          {/* Names move to the tooltip, but keyboard and mouse users still
              need a way to tell two screenshots apart without hovering the
              OS tooltip. The strip appears only while the tile is engaged. */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 truncate rounded-b-[7px] bg-gradient-to-t from-black/75 to-transparent px-1.5 pb-1 pt-4 text-[9px] font-medium leading-3 text-white/90 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
          >
            {attachment.name}
          </span>
          {onRemove ? (
            <button
              type="button"
              title={t("transcript.remove_short")}
              aria-label={t("composer.attach_remove_aria", {
                name: attachment.name,
              })}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.stopPropagation();
                onRemove();
              }}
              className="absolute right-1 top-1 z-10 grid size-[18px] place-items-center rounded-full border border-white/15 bg-black/45 text-white/80 backdrop-blur-sm transition hover:bg-black/65 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X aria-hidden className="size-2.5" strokeWidth={2} />
            </button>
          ) : null}
        </div>
        {lightbox}
      </>
    );
  }

  return (
    <>
      <div
        className={`group relative flex h-9 max-w-56 items-center gap-1.5 rounded-lg border border-content/10 bg-content/[0.04] py-0.5 pl-0.5 pr-1 transition-colors hover:border-content/20 attachment-tile${hidden ? " hidden" : ""}`}
        title={attachment.path ?? attachment.name}
      >
        {flagged ? (
          <span
            key={flagToken}
            data-attachment-flagged=""
            className="attachment-tile-flag"
          />
        ) : null}
        {image ? (
          <button
            type="button"
            aria-label={t("media.open_full_screen", {
              name: attachment.name,
            })}
            title={t("media.open_full_screen", { name: attachment.name })}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              event.stopPropagation();
              setPreviewOpen(true);
            }}
            className="relative size-7 shrink-0 overflow-hidden rounded-md bg-content/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {/* The chip is a glance, not the preview: a 28px square shows
                more of the screenshot when cropped than letterboxed. The
                full frame is one click away in the lightbox. */}
            <img
              src={src ?? undefined}
              alt=""
              draggable={false}
              onError={onError}
              className="size-full object-cover"
            />
          </button>
        ) : (
          <span
            className={`grid size-7 shrink-0 place-items-center rounded-md font-mono text-[9px] font-bold ${tone.className}`}
          >
            {tone.label}
          </span>
        )}

        <span className="min-w-0 flex-1">
          <span className="block truncate text-[9.5px] font-medium leading-3.5 text-content/90">
            {attachment.kind === "image" && failed
              ? t("session.attachment.removed")
              : attachment.name}
          </span>
          <span className="mt-px block truncate font-mono text-[8px] leading-3 text-content/40">
            {formatFileSize(attachment.size)} · {type || tone.label}
          </span>
        </span>

        {onRemove ? (
          <button
            type="button"
            title={t("transcript.remove_short")}
            aria-label={t("composer.attach_remove_aria", {
              name: attachment.name,
            })}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              event.stopPropagation();
              onRemove();
            }}
            className="grid size-4 shrink-0 place-items-center rounded-full text-content/40 opacity-0 transition hover:bg-white/10 hover:text-white focus-visible:opacity-100 group-hover:opacity-100"
          >
            <X aria-hidden className="size-2.5" strokeWidth={2} />
          </button>
        ) : null}
      </div>
      {lightbox}
    </>
  );
}
