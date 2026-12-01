import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  containRect,
  focalFromPointer,
  regionCenter,
  visibleRegion,
  type ImageSize,
} from "../model/chatBackground/geometry";
import type { BackgroundLayout } from "../model/chatBackground/layout";

function clamp(value: number) {
  return Math.min(1, Math.max(0, value));
}

const PAD_WIDTH = 176;
const PAD_HEIGHT = 112;

export function FocalPad({
  src,
  imageSize,
  chatAspect,
  paneWidth,
  paneHeight,
  layout,
  onChange,
}: {
  src: string | null;
  imageSize: ImageSize | null;
  chatAspect: number;
  paneWidth: number;
  paneHeight: number;
  layout: BackgroundLayout;
  onChange: (value: { x: number; y: number }) => void;
}) {
  const { t } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    pointerX: number;
    pointerY: number;
    start: { x: number; y: number };
    rect: { left: number; top: number; width: number; height: number };
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [size, setSize] = useState({ width: PAD_WIDTH, height: PAD_HEIGHT });

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () =>
      setSize({
        width: element.clientWidth || PAD_WIDTH,
        height: element.clientHeight || PAD_HEIGHT,
      });
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const geometry = useMemo(
    () =>
      imageSize
        ? {
            imageWidth: imageSize.width,
            imageHeight: imageSize.height,
            boxAspect: chatAspect,
            boxWidth: paneWidth,
            boxHeight: paneHeight,
            fit: layout.fit,
            zoom: layout.zoom,
          }
        : null,
    [imageSize, chatAspect, paneWidth, paneHeight, layout.fit, layout.zoom],
  );
  const imageRect = imageSize
    ? containRect(size.width, size.height, imageSize.width, imageSize.height)
    : null;
  const region = geometry ? visibleRegion({ ...geometry, focal: layout.focal }) : null;

  const move = useCallback(
    (event: PointerEvent | ReactPointerEvent) => {
      const current = drag.current;
      if (current) {
        const center = {
          x: clamp(
            current.start.x +
              (event.clientX - current.pointerX) / current.rect.width,
          ),
          y: clamp(
            current.start.y +
              (event.clientY - current.pointerY) / current.rect.height,
          ),
        };
        if (!geometry) return;
        onChange(focalFromPointer(center, geometry));
        return;
      }
      if (imageSize) return;
      const rect = ref.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;
      onChange({
        x: clamp((event.clientX - rect.left) / rect.width),
        y: clamp((event.clientY - rect.top) / rect.height),
      });
    },
    [geometry, imageSize, onChange],
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: PointerEvent) => move(event);
    const onUp = () => {
      drag.current = null;
      setDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [dragging, move]);

  const nudge = (event: ReactKeyboardEvent) => {
    const step = event.shiftKey ? 0.1 : 0.01;
    const next = { ...layout.focal };
    if (event.key === "ArrowLeft") next.x = clamp(next.x - step);
    else if (event.key === "ArrowRight") next.x = clamp(next.x + step);
    else if (event.key === "ArrowUp") next.y = clamp(next.y - step);
    else if (event.key === "ArrowDown") next.y = clamp(next.y + step);
    else return;
    event.preventDefault();
    onChange(next);
  };

  return (
    <div
      ref={ref}
      data-focal-pad
      aria-hidden={imageSize ? undefined : true}
      onPointerDown={
        imageSize
          ? undefined
          : (event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              move(event);
              setDragging(true);
            }
      }
      className={`chat-background-checker relative h-28 w-44 shrink-0 touch-none overflow-hidden rounded-md border border-content/10 ${
        imageSize ? "" : "cursor-crosshair"
      }`}
    >
      {imageSize && src && imageRect ? (
        <>
          <img
            src={src}
            alt=""
            aria-hidden
            draggable={false}
            className="pointer-events-none absolute object-contain select-none"
            style={{
              left: imageRect.left,
              top: imageRect.top,
              width: imageRect.width,
              height: imageRect.height,
            }}
          />
          {region && imageRect ? (
            <div
              role="group"
              aria-label={t(
                "settings.appearance.chat_background.focal.drag",
              )}
              tabIndex={0}
              data-focal-frame
              onKeyDown={nudge}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.focus();
                event.currentTarget.setPointerCapture?.(event.pointerId);
                drag.current = {
                  pointerX: event.clientX,
                  pointerY: event.clientY,
                  start: regionCenter(region),
                  rect: imageRect,
                };
                setDragging(true);
              }}
              onPointerUp={(event) => {
                event.currentTarget.releasePointerCapture?.(event.pointerId);
                drag.current = null;
                setDragging(false);
              }}
              onPointerCancel={() => {
                drag.current = null;
                setDragging(false);
              }}
              className="absolute cursor-move border border-white bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              style={{
                left: imageRect.left + region.x * imageRect.width,
                top: imageRect.top + region.y * imageRect.height,
                width: region.width * imageRect.width,
                height: region.height * imageRect.height,
              }}
            >
              <span className="pointer-events-none absolute top-1/2 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-accent shadow" />
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="absolute inset-x-0 top-1/2 h-px bg-content/10" />
          <div className="absolute inset-y-0 left-1/2 w-px bg-content/10" />
          <div
            className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-accent shadow"
            style={{
              left: `${layout.focal.x * 100}%`,
              top: `${layout.focal.y * 100}%`,
            }}
          />
        </>
      )}
    </div>
  );
}
