import { useContext, useEffect, useState, type ComponentProps } from "react";
import { isInboxMediaUrl } from "../../inbox/data/inboxMedia";
import { InboxMedia } from "../../inbox/ui/InboxMedia";
import { isNoteImagePath } from "../../notes/data/noteImages";
import {
  resolveDocumentImage,
  resolveWorkspaceFileReference,
} from "../../../shared/lib/paths";
import { logError } from "../../../shared/lib/log";
import { DocumentImage, ImageAltText } from "./DocumentImage";
import { isLocalMediaPath, LocalMedia } from "./LocalMedia";
import {
  FileOpenContext,
  LocalMediaContext,
  RemoteMediaContext,
} from "./AgentMarkdownContext";
import { convertFileSrc, invoke, openUrl } from "./AgentMarkdownPlatform";
import { textContent } from "./AgentMarkdownText";

type MarkdownLinkProps = ComponentProps<"a"> & { node?: unknown };

export function MarkdownLink({
  href,
  children,
  className,
  node: _node,
  onClick,
  onContextMenu,
  dir,
  ...props
}: MarkdownLinkProps) {
  const allowRemoteMedia = useContext(RemoteMediaContext);
  const { cwd, onOpenFile, onFileContextMenu } = useContext(FileOpenContext);
  const file = href ? resolveWorkspaceFileReference(href, cwd) : undefined;
  const label = textContent(children);
  const localMedia = useContext(LocalMediaContext);
  if (allowRemoteMedia && href && isInboxMediaUrl(href)) {
    return <InboxMedia src={href} alt={label} />;
  }

  const link = (
    <a
      href={href}
      className={`text-sky-400/90 hover:text-sky-300 hover:underline ${className ?? ""}`}
      {...props}
      dir={dir ?? "auto"}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        if (file && onOpenFile) {
          event.preventDefault();
          onOpenFile(file.path, file.navigation);
          return;
        }
        event.preventDefault();
        if (href && /^https?:\/\//i.test(href)) {
          void openUrl(href).catch((error) => {
            logError("Failed to open web link:", error);
          });
        }
      }}
      onContextMenu={(event) => {
        onContextMenu?.(event);
        if (event.defaultPrevented || !file || !onFileContextMenu) return;
        onFileContextMenu(event, file.path, file.navigation);
      }}
    >
      {children}
    </a>
  );
  if (localMedia && file && isLocalMediaPath(file.path)) {
    return (
      <LocalMedia
        path={file.path}
        label={label}
        onOpen={onOpenFile ? () => onOpenFile(file.path) : undefined}
        fallback={link}
      />
    );
  }
  return link;
}

type MarkdownImageProps = ComponentProps<"img"> & { node?: unknown };

const noteImageSrcCache = new Map<string, string>();

function NoteAssetImage({
  asset,
  alt,
  ...props
}: Omit<MarkdownImageProps, "src" | "node"> & { asset: string }) {
  // Keep the asset beside its resolved src: React can reuse this component
  // when a streamed reply swaps one note image for another, and a stale src
  // would otherwise short-circuit the load for the new asset.
  const [resolved, setResolved] = useState(() => ({
    asset,
    src: noteImageSrcCache.get(asset),
  }));
  const src =
    resolved.asset === asset ? resolved.src : noteImageSrcCache.get(asset);

  useEffect(() => {
    if (src) return;
    let cancelled = false;
    void invoke<string>("notes_image_path", { asset })
      .then((path) => {
        const next = convertFileSrc(path);
        noteImageSrcCache.set(asset, next);
        if (!cancelled) setResolved({ asset, src: next });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [asset, src]);

  return (
    <img
      {...props}
      src={src}
      alt={alt ?? ""}
      data-note-image={asset}
      draggable={false}
      loading="lazy"
    />
  );
}

export function MarkdownImage({
  src,
  alt,
  node: _node,
  ...props
}: MarkdownImageProps) {
  const allowRemoteMedia = useContext(RemoteMediaContext);
  const localMedia = useContext(LocalMediaContext);
  const { cwd, onOpenFile, documentImages } = useContext(FileOpenContext);
  const url = typeof src === "string" ? src.trim() : "";
  if (url.startsWith("data:image/")) {
    return <img {...props} src={url} alt={alt ?? ""} />;
  }
  if (isNoteImagePath(url)) {
    return <NoteAssetImage {...props} asset={url} alt={alt} />;
  }
  if (documentImages) {
    const image = resolveDocumentImage(
      url,
      documentImages.documentPath,
      documentImages.root,
    );
    if (!image) return <ImageAltText alt={alt} title={url || undefined} />;
    return (
      <DocumentImage
        path={image.path}
        root={documentImages.root}
        relative={image.relative}
        alt={alt}
        title={props.title}
        width={props.width}
        height={props.height}
        align={(props as { align?: string }).align}
      />
    );
  }
  const file =
    localMedia && url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)
      ? resolveWorkspaceFileReference(url, cwd)
      : undefined;
  if (file && isLocalMediaPath(file.path)) {
    return (
      <LocalMedia
        path={file.path}
        label={alt ?? ""}
        onOpen={onOpenFile ? () => onOpenFile(file.path) : undefined}
        fallback={null}
      />
    );
  }
  if (!allowRemoteMedia || !url || !isInboxMediaUrl(url)) return null;
  return <InboxMedia src={url} alt={alt} />;
}

/**
 * A document's `<picture>` shows its `<img>`, which loads through
 * MarkdownImage. A `<source>` would make the webview fetch its own URL
 * instead, so documents drop them.
 */
export function MarkdownPictureSource({
  node: _node,
  ...props
}: ComponentProps<"source"> & { node?: unknown }) {
  const { documentImages } = useContext(FileOpenContext);
  return documentImages ? null : <source {...props} />;
}
