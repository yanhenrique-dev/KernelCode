import { useEffect, useRef, useState } from "react";
import { AlertCircle } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { basename } from "../../../shared/lib/paths";
import { formatFileSize } from "../model/filePreview";
import { BinaryFileViewCard } from "./BinaryFileViewCard";

/** A video preview whose decoder failures fall back to the media card. */
export function BinaryFileViewVideo({
  path,
  cwd,
  url,
  size,
  visible,
  onRetry,
}: {
  path: string;
  cwd: string;
  url: string;
  size: number;
  visible: boolean;
  onRetry: () => void;
}) {
  const { t } = useLocale();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [metadata, setMetadata] = useState<{
    width: number;
    height: number;
    duration: number;
  } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    const pauseWhenHidden = () => {
      if (!visible || document.hidden) video?.pause();
    };
    pauseWhenHidden();
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () =>
      document.removeEventListener("visibilitychange", pauseWhenHidden);
  }, [visible, failed]);

  const releaseSource = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(releaseSource.current);
    },
    [],
  );
  useEffect(() => {
    const video = videoRef.current;
    // A StrictMode replay runs this again straight after the cleanup. Keep the
    // load in flight: aborting and restarting it in one task can leave Linux
    // WebKit's media pipeline stalled without metadata or an error.
    window.clearTimeout(releaseSource.current);
    if (video && !video.hasAttribute("src")) {
      video.src = url;
      video.load();
    }
    return () => {
      if (!video) return;
      video.pause();
      // Free the decoder once the element is really gone.
      releaseSource.current = window.setTimeout(() => {
        video.removeAttribute("src");
        video.load();
      });
    };
  }, [url, failed]);

  if (failed) {
    return (
      <BinaryFileViewCard
        path={path}
        cwd={cwd}
        title={t("preview.video.unplayable", { name: basename(path) })}
        detail={t("preview.video.unsupported")}
        icon={<AlertCircle className="mx-auto mb-3 size-5 text-red-400" />}
        onRetry={onRetry}
        offerOpen
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 items-center justify-center bg-black/80 p-4">
        <video
          ref={videoRef}
          src={url}
          controls
          playsInline
          preload="metadata"
          aria-label={t("preview.video.label", { name: basename(path) })}
          className="h-full w-full object-contain"
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            setMetadata({
              width: video.videoWidth,
              height: video.videoHeight,
              duration: video.duration,
            });
          }}
          onPlay={(event) => {
            if (!visible || document.hidden) event.currentTarget.pause();
          }}
          onError={(event) => {
            if (event.currentTarget.hasAttribute("src")) setFailed(true);
          }}
        />
      </div>
      <footer className="flex h-8 shrink-0 items-center gap-3 border-t border-stroke px-3 text-[11px] text-content/50">
        <span className="tabular-nums">
          {metadata ? `${metadata.width} × ${metadata.height}` : "—"}
        </span>
        {metadata && Number.isFinite(metadata.duration) ? (
          <span className="tabular-nums">
            {Math.floor(metadata.duration / 60)}:
            {String(Math.floor(metadata.duration % 60)).padStart(2, "0")}
          </span>
        ) : null}
        <span className="tabular-nums">{formatFileSize(size)}</span>
        <span className="uppercase">{basename(path).split(".").pop()}</span>
      </footer>
    </div>
  );
}
