import { useCallback, useEffect, useState } from "react";
import { AlertCircle } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { basename } from "../../../shared/lib/paths";
import { FilePreviewUnavailable } from "./FilePreviewUnavailable";
import { sniffImageMime, videoMimeForPath } from "../model/filePreview";
import { watchFile } from "../model/fileWatch";
import { readBinaryFile } from "./BinaryFileViewActions";
import { BinaryFileViewCard } from "./BinaryFileViewCard";
import { BinaryFileViewImage } from "./BinaryFileViewImage";
import { BinaryFileViewVideo } from "./BinaryFileViewVideo";

type Props = { path: string; cwd: string; visible?: boolean };

type LoadState =
  | { status: "loading" }
  | { status: "ready"; url: string; mime: string; size: number }
  | { status: "unsupported"; size: number }
  | { status: "error"; message: string };

/**
 * Read-only image and video previews, with a card for unreadable media.
 */
export function BinaryFileView({ path, cwd, visible = true }: Props) {
  const { t } = useLocale();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    setState({ status: "loading" });

    readBinaryFile(path).then(
      (bytes) => {
        if (cancelled) return;
        // Images are sniffed; videos receive only an explicit video MIME and
        // are validated by the media decoder. Neither can become a document.
        const mime = videoMimeForPath(path) ?? sniffImageMime(bytes);
        if (!mime) {
          setState({ status: "unsupported", size: bytes.byteLength });
          return;
        }
        created = URL.createObjectURL(new Blob([bytes], { type: mime }));
        setState({
          status: "ready",
          url: created,
          mime,
          size: bytes.byteLength,
        });
      },
      (cause: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          message: cause instanceof Error ? cause.message : String(cause),
        });
      },
    );

    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [path, reloadKey]);

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);

  useEffect(() => {
    let timer = 0;
    const stop = watchFile(path, () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(reload, 50);
    });
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, [path, reload]);

  if (state.status === "loading") {
    return (
      <div className="grid h-full place-items-center text-[12px] text-content/45">
        {t("preview.image.opening", { name: basename(path) })}
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <BinaryFileViewCard
        path={path}
        cwd={cwd}
        title={t("preview.image.unopenable", { name: basename(path) })}
        detail={state.message}
        icon={<AlertCircle className="mx-auto mb-3 size-5 text-red-400" />}
        onRetry={reload}
        offerOpen={videoMimeForPath(path) !== null}
      />
    );
  }

  if (state.status === "unsupported") {
    return <FilePreviewUnavailable path={path} cwd={cwd} />;
  }

  if (state.mime.startsWith("video/")) {
    return (
      <BinaryFileViewVideo
        key={state.url}
        path={path}
        cwd={cwd}
        url={state.url}
        size={state.size}
        visible={visible}
        onRetry={reload}
      />
    );
  }

  return (
    <BinaryFileViewImage
      url={state.url}
      size={state.size}
      mime={state.mime}
      label={basename(path)}
    />
  );
}
