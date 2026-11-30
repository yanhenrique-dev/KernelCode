import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, useMemo } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { ColorPickerPopover } from "../../../shared/ui/ColorPickerPopover";
import { Popover } from "../../../shared/ui/Popover";
import {
  CHAT_BACKGROUND_DEFAULTS,
  type BackgroundAdjust,
} from "../model/chatBackground/config";
import {
  containRect,
  focalFromPointer,
  regionCenter,
  visibleRegion,
  type ImageSize,
} from "../model/chatBackground/geometry";
import type { BackgroundLayout } from "../model/chatBackground/layout";
import { CardSection, ResetButton, Row, Slider } from "./controls";

function clamp(value: number) {
  return Math.min(1, Math.max(0, value));
}

const PAD_WIDTH = 176;
const PAD_HEIGHT = 112;

function FocalPad({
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

function TintColorButton({
  color,
  onColor,
}: {
  color: string;
  onColor: (color: string) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  return (
    <span ref={root} className="inline-flex align-middle">
      <button
        type="button"
        aria-label={t("settings.appearance.chat_background.adjust.tint.color")}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="size-4 rounded-full border border-content/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        style={{ background: color }}
      />
      <Popover
        open={open}
        anchor={root}
        side="bottom"
        align="start"
        width={248}
        onDismiss={() => setOpen(false)}
        className="px-2 pb-2"
      >
        <ColorPickerPopover value={color} onChange={onColor} />
      </Popover>
    </span>
  );
}

/** File framing: zoom and the focal point, which share one block. */
export function ChatBackgroundFramingControls({
  src,
  imageSize,
  chatAspect,
  paneWidth,
  paneHeight,
  layout,
  onZoom,
  onFocal,
}: {
  src: string | null;
  imageSize: ImageSize | null;
  chatAspect: number;
  paneWidth: number;
  paneHeight: number;
  layout: BackgroundLayout;
  onZoom: (percent: number) => void;
  onFocal: (focal: { x: number; y: number }) => void;
}) {
  const { t } = useLocale();
  const zoom = Math.round(layout.zoom * 100);
  const focalX = Math.round(layout.focal.x * 100);
  const focalY = Math.round(layout.focal.y * 100);
  const changed =
    zoom !== Math.round(CHAT_BACKGROUND_DEFAULTS.zoom * 100) ||
    focalX !== Math.round(CHAT_BACKGROUND_DEFAULTS.focal.x * 100) ||
    focalY !== Math.round(CHAT_BACKGROUND_DEFAULTS.focal.y * 100);

  return (
    <CardSection
      title={t("settings.appearance.chat_background.section.framing")}
      action={
        <ResetButton
          label={t("settings.appearance.chat_background.framing.reset")}
          ariaLabel={t("settings.appearance.chat_background.restore.aria", {
            section: t("settings.appearance.chat_background.section.framing"),
          })}
          onClick={() => {
            onZoom(CHAT_BACKGROUND_DEFAULTS.zoom * 100);
            onFocal(CHAT_BACKGROUND_DEFAULTS.focal);
          }}
          disabled={!changed}
        />
      }
    >
      <Row
        label={t("settings.appearance.chat_background.zoom.label")}
        description={t(
          "settings.appearance.chat_background.zoom.description",
        )}
      >
        <Slider
          label={t("settings.appearance.chat_background.zoom.slider")}
          value={zoom}
          display={`${zoom}%`}
          min={100}
          max={400}
          onChange={onZoom}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t("settings.appearance.chat_background.zoom.label"),
          })}
        />
      </Row>
      <div className="px-4 pt-3.5 pb-4">
        <div className="flex flex-wrap items-start gap-4">
          <FocalPad
            src={src}
            imageSize={imageSize}
            chatAspect={chatAspect}
            paneWidth={paneWidth}
            paneHeight={paneHeight}
            layout={layout}
            onChange={onFocal}
          />
          <div className="flex min-w-0 flex-1 flex-col items-end gap-2">
            <div className="w-full min-w-0">
              <div className="text-[13px] font-medium text-content">
                {t("settings.appearance.chat_background.focal.label")}
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-content/45">
                {t("settings.appearance.chat_background.focal.description")}
              </p>
            </div>
            <div className="flex w-full items-center justify-end gap-3">
              <span className="w-20 shrink-0 text-right text-[12px] text-content/45">
                {t(
                  "settings.appearance.chat_background.focal.horizontal.short",
                )}
              </span>
              <Slider
                label={t(
                  "settings.appearance.chat_background.focal.horizontal",
                )}
                value={focalX}
                display={`${focalX}%`}
                min={0}
                max={100}
                onChange={(percent) =>
                  onFocal({ ...layout.focal, x: percent / 100 })
                }
                editable
                unit="%"
                valueLabel={t("settings.appearance.chat_background.value", {
                  label: t(
                    "settings.appearance.chat_background.focal.horizontal",
                  ),
                })}
              />
            </div>
            <div className="flex w-full items-center justify-end gap-3">
              <span className="w-20 shrink-0 text-right text-[12px] text-content/45">
                {t(
                  "settings.appearance.chat_background.focal.vertical.short",
                )}
              </span>
              <Slider
                label={t("settings.appearance.chat_background.focal.vertical")}
                value={focalY}
                display={`${focalY}%`}
                min={0}
                max={100}
                onChange={(percent) =>
                  onFocal({ ...layout.focal, y: percent / 100 })
                }
                editable
                unit="%"
                valueLabel={t("settings.appearance.chat_background.value", {
                  label: t(
                    "settings.appearance.chat_background.focal.vertical",
                  ),
                })}
              />
            </div>
            <SecondaryButton
              onClick={() =>
                onFocal({ x: 0.5, y: 0.5 })
              }
              disabled={focalX === 50 && focalY === 50}
            >
              {t("settings.appearance.chat_background.focal.center")}
            </SecondaryButton>
          </div>
        </div>
      </div>
    </CardSection>
  );
}

/** Image-level adjustments, moved to the Effects tab. */
export function ChatBackgroundAdjustControls({
  adjust,
  onAdjust,
  onAdjustStart,
  onAdjustEnd,
}: {
  adjust: BackgroundAdjust;
  onAdjust: (patch: BackgroundAdjust) => void;
  onAdjustStart: () => void;
  onAdjustEnd: () => void;
}) {
  const { t } = useLocale();
  const tint = adjust.tint ?? { color: "#000000", amount: 0 };
  const defaults = CHAT_BACKGROUND_DEFAULTS.adjust;
  const changed =
    (adjust.blur ?? 0) !== defaults.blur ||
    (adjust.brightness ?? 1) !== defaults.brightness ||
    (adjust.contrast ?? 1) !== defaults.contrast ||
    (adjust.saturation ?? 1) !== defaults.saturation ||
    (adjust.vignette ?? 0) !== defaults.vignette ||
    (adjust.grain ?? 0) !== defaults.grain ||
    (adjust.tint?.amount ?? 0) > 0;

  return (
    <CardSection
      title={t("settings.appearance.chat_background.section.adjust")}
      action={
        <ResetButton
          label={t("settings.appearance.chat_background.restore")}
          ariaLabel={t("settings.appearance.chat_background.restore.aria", {
            section: t("settings.appearance.chat_background.section.adjust"),
          })}
          onClick={() =>
            onAdjust({
              blur: 0,
              brightness: 1,
              contrast: 1,
              saturation: 1,
              tint: undefined,
              vignette: 0,
              grain: 0,
            })
          }
          disabled={!changed}
        />
      }
    >
      <Row
        label={t("settings.appearance.chat_background.adjust.blur.label")}
        description={t(
          "settings.appearance.chat_background.adjust.blur.description",
        )}
      >
        <Slider
          label={t("settings.appearance.chat_background.adjust.blur.slider")}
          value={adjust.blur ?? 0}
          display={`${adjust.blur ?? 0}px`}
          min={0}
          max={40}
          onChange={(blur) => onAdjust({ blur })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="px"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t("settings.appearance.chat_background.adjust.blur.label"),
          })}
        />
      </Row>
      <Row
        label={t("settings.appearance.chat_background.adjust.brightness.label")}
        description={t(
          "settings.appearance.chat_background.adjust.brightness.description",
        )}
      >
        <Slider
          label={t(
            "settings.appearance.chat_background.adjust.brightness.slider",
          )}
          value={Math.round((adjust.brightness ?? 1) * 100)}
          display={`${Math.round((adjust.brightness ?? 1) * 100)}%`}
          min={50}
          max={150}
          onChange={(percent) => onAdjust({ brightness: percent / 100 })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t(
              "settings.appearance.chat_background.adjust.brightness.label",
            ),
          })}
        />
      </Row>
      <Row
        label={t("settings.appearance.chat_background.adjust.contrast.label")}
        description={t(
          "settings.appearance.chat_background.adjust.contrast.description",
        )}
      >
        <Slider
          label={t(
            "settings.appearance.chat_background.adjust.contrast.slider",
          )}
          value={Math.round((adjust.contrast ?? 1) * 100)}
          display={`${Math.round((adjust.contrast ?? 1) * 100)}%`}
          min={50}
          max={150}
          onChange={(percent) => onAdjust({ contrast: percent / 100 })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t(
              "settings.appearance.chat_background.adjust.contrast.label",
            ),
          })}
        />
      </Row>
      <Row
        label={t("settings.appearance.chat_background.adjust.saturation.label")}
        description={t(
          "settings.appearance.chat_background.adjust.saturation.description",
        )}
      >
        <Slider
          label={t(
            "settings.appearance.chat_background.adjust.saturation.slider",
          )}
          value={Math.round((adjust.saturation ?? 1) * 100)}
          display={`${Math.round((adjust.saturation ?? 1) * 100)}%`}
          min={0}
          max={200}
          onChange={(percent) => onAdjust({ saturation: percent / 100 })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t(
              "settings.appearance.chat_background.adjust.saturation.label",
            ),
          })}
        />
      </Row>
      <Row
        label={
          <span className="inline-flex items-center gap-2">
            {t("settings.appearance.chat_background.adjust.tint.label")}
            <TintColorButton
              color={tint.color}
              onColor={(color) =>
                onAdjust({ tint: { color, amount: tint.amount } })
              }
            />
          </span>
        }
        description={t(
          "settings.appearance.chat_background.adjust.tint.description",
        )}
      >
        <Slider
          label={t("settings.appearance.chat_background.adjust.tint.amount")}
          value={Math.round(tint.amount * 100)}
          display={`${Math.round(tint.amount * 100)}%`}
          min={0}
          max={100}
          onChange={(percent) =>
            onAdjust({ tint: { color: tint.color, amount: percent / 100 } })
          }
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t("settings.appearance.chat_background.adjust.tint.amount"),
          })}
        />
      </Row>
      <Row
        label={t("settings.appearance.chat_background.adjust.vignette.label")}
        description={t(
          "settings.appearance.chat_background.adjust.vignette.description",
        )}
      >
        <Slider
          label={t(
            "settings.appearance.chat_background.adjust.vignette.slider",
          )}
          value={Math.round((adjust.vignette ?? 0) * 100)}
          display={`${Math.round((adjust.vignette ?? 0) * 100)}%`}
          min={0}
          max={100}
          onChange={(percent) => onAdjust({ vignette: percent / 100 })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t(
              "settings.appearance.chat_background.adjust.vignette.label",
            ),
          })}
        />
      </Row>
      <Row
        label={t("settings.appearance.chat_background.adjust.grain.label")}
        description={t(
          "settings.appearance.chat_background.adjust.grain.description",
        )}
      >
        <Slider
          label={t("settings.appearance.chat_background.adjust.grain.slider")}
          value={Math.round((adjust.grain ?? 0) * 100)}
          display={`${Math.round((adjust.grain ?? 0) * 100)}%`}
          min={0}
          max={100}
          onChange={(percent) => onAdjust({ grain: percent / 100 })}
          onStart={onAdjustStart}
          onEnd={onAdjustEnd}
          editable
          unit="%"
          valueLabel={t("settings.appearance.chat_background.value", {
            label: t("settings.appearance.chat_background.adjust.grain.label"),
          })}
        />
      </Row>
    </CardSection>
  );
}
