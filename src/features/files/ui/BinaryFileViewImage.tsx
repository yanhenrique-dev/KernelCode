import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Minus, Plus } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { formatFileSize } from "../model/filePreview";
import { resolveZoomKeybinding } from "../../settings/model/zoomKeybinding";

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 16;
const ZOOM_STEP = 1.5;

type Zoom = number | "fit";
/** An image point that must stay under a client point after a zoom renders. */
type ZoomAnchor = {
  imageX: number;
  imageY: number;
  clientX: number;
  clientY: number;
};

/** The zoomable image surface: pointer, wheel and keyboard share one scale. */
export function BinaryFileViewImage({
  url,
  size,
  mime,
  label,
}: {
  url: string;
  size: number;
  mime: string;
  label: string;
}) {
  const { t } = useLocale();
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoomState] = useState<Zoom>("fit");
  const [hovered, setHovered] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const zoomRef = useRef<Zoom>(zoom);
  const anchorRef = useRef<ZoomAnchor | null>(null);

  const setZoom = useCallback((next: Zoom) => {
    anchorRef.current = null;
    zoomRef.current = next;
    setZoomState(next);
  }, []);

  /** The rendered scale, including what "fit" works out to right now. */
  const currentScale = useCallback(() => {
    const value = zoomRef.current;
    if (value !== "fit") return value;
    const image = imageRef.current;
    if (!image?.naturalWidth) return 1;
    return image.getBoundingClientRect().width / image.naturalWidth;
  }, []);

  // Zooms so the image point under (clientX, clientY) stays there.
  const zoomAt = useCallback(
    (next: number, clientX: number, clientY: number) => {
      const image = imageRef.current;
      if (!image) return;
      const scale = currentScale();
      const rect = image.getBoundingClientRect();
      setZoom(clampZoom(next));
      anchorRef.current = {
        imageX: (clientX - rect.left) / scale,
        imageY: (clientY - rect.top) / scale,
        clientX,
        clientY,
      };
    },
    [currentScale, setZoom],
  );

  const zoomAtCenter = useCallback(
    (next: number) => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const rect = scroller.getBoundingClientRect();
      zoomAt(next, rect.left + rect.width / 2, rect.top + rect.height / 2);
    },
    [zoomAt],
  );

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const image = imageRef.current;
    const scroller = scrollerRef.current;
    anchorRef.current = null;
    if (!anchor || !image || !scroller || zoom === "fit") return;
    const rect = image.getBoundingClientRect();
    scroller.scrollLeft += rect.left + anchor.imageX * zoom - anchor.clientX;
    scroller.scrollTop += rect.top + anchor.imageY * zoom - anchor.clientY;
  }, [zoom]);

  // Ctrl+scroll zooms; a plain scroll still pans the scroller.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      const factor = Math.exp(-event.deltaY * unit * 0.01);
      zoomAt(currentScale() * factor, event.clientX, event.clientY);
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => scroller.removeEventListener("wheel", onWheel);
  }, [currentScale, zoomAt]);

  // While the pointer is over the preview, the zoom keys act on the image
  // instead of the app.
  useEffect(() => {
    if (!hovered) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const action = resolveZoomKeybinding(event);
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      if (action === "zoom-reset") setZoom("fit");
      else
        zoomAtCenter(
          action === "zoom-in"
            ? currentScale() * ZOOM_STEP
            : currentScale() / ZOOM_STEP,
        );
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [hovered, currentScale, setZoom, zoomAtCenter]);

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      data-image-zoom={hovered ? "" : undefined}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <div
        ref={scrollerRef}
        className="grid min-h-0 flex-1 place-items-center overflow-auto overscroll-contain p-4"
        style={{
          // A checkerboard so transparent PNGs read as transparent rather than
          // as whatever the theme background happens to be.
          backgroundImage:
            "linear-gradient(45deg, rgba(128,128,128,0.10) 25%, transparent 25%, transparent 75%, rgba(128,128,128,0.10) 75%), linear-gradient(45deg, rgba(128,128,128,0.10) 25%, transparent 25%, transparent 75%, rgba(128,128,128,0.10) 75%)",
          backgroundSize: "16px 16px",
          backgroundPosition: "0 0, 8px 8px",
        }}
      >
        <img
          ref={imageRef}
          src={url}
          alt={label}
          width={natural?.w}
          height={natural?.h}
          draggable={false}
          onLoad={(event) =>
            setNatural({
              w: event.currentTarget.naturalWidth,
              h: event.currentTarget.naturalHeight,
            })
          }
          onClick={(event) => {
            if (zoomRef.current === "fit")
              zoomAt(1, event.clientX, event.clientY);
            else setZoom("fit");
          }}
          className={
            zoom === "fit"
              ? "max-h-full max-w-full object-contain"
              : "max-w-none object-contain"
          }
          style={
            zoom === "fit" || !natural
              ? undefined
              : { width: natural.w * zoom, height: natural.h * zoom }
          }
        />
      </div>
      <footer className="flex h-8 shrink-0 items-center gap-3 border-t border-stroke px-3 text-[11px] text-content/50">
        <span className="tabular-nums">
          {natural ? `${natural.w} × ${natural.h}` : "—"}
        </span>
        <span className="tabular-nums">{formatFileSize(size)}</span>
        <span className="uppercase">{mime.replace(/^image\//, "")}</span>
        <span className="flex-1" />
        <ZoomButton
          label={t("menu.image.zoom_out")}
          onClick={() => zoomAtCenter(currentScale() / ZOOM_STEP)}
        >
          <Minus className="size-3" strokeWidth={1.75} />
        </ZoomButton>
        <button
          type="button"
          title={t("menu.image.fit_window")}
          onClick={() => setZoom("fit")}
          className="w-11 rounded text-center tabular-nums hover:text-content"
        >
          {zoom === "fit" ? t("menu.image.fit") : `${Math.round(zoom * 100)}%`}
        </button>
        <ZoomButton
          label={t("menu.image.zoom_in")}
          onClick={() => zoomAtCenter(currentScale() * ZOOM_STEP)}
        >
          <Plus className="size-3" strokeWidth={1.75} />
        </ZoomButton>
      </footer>
    </div>
  );
}

function ZoomButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="grid size-5 place-items-center rounded hover:bg-content/10 hover:text-content"
    >
      {children}
    </button>
  );
}

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}
