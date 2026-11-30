import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { hexToHsv, hsvToHex, normalizeHex, type Hsv } from "../lib/colorUtils";
import { useLocale } from "../lib/locale";
import { Pipette } from "./icons";

const HEX_COLOR = /^#?[0-9a-fA-F]{6}$/;

export interface ColorPickerPopoverProps {
  value: string;
  onChange: (hex: string) => void;
  className?: string;
  /** Drops the panel chrome when the caller already provides a popover frame. */
  bare?: boolean;
}

export interface ColorSwatchRowProps {
  colors: readonly string[];
  labels?: readonly string[];
  colorIndex: number | null | undefined;
  customColor: string | null | undefined;
  customPickerOpen: boolean;
  customHighlighted?: boolean;
  onPickIndex: (index: number) => void;
  onToggleCustom?: () => void;
  className?: string;
  size?: "sm" | "lg" | "menu";
}

export function ColorSwatchRow({
  colors,
  labels,
  colorIndex,
  customColor,
  customPickerOpen,
  customHighlighted,
  onPickIndex,
  onToggleCustom,
  className,
  size = "sm",
}: ColorSwatchRowProps) {
  const { t } = useLocale();
  const menu = size === "menu";
  const hit = size === "lg" ? "size-9" : menu ? "size-6" : "size-5";
  const dot = size === "lg" ? "size-7" : menu ? "size-[18px]" : "size-3.5";
  const pipetteActive =
    customHighlighted ?? (customColor != null || customPickerOpen);
  return (
    <div
      className={className ?? "flex items-center justify-between gap-1 px-0.5"}
    >
      {colors.map((color, index) => {
        const label = labels?.[index] ?? t("picker.color.fallback", { index: index + 1 });
        const selected =
          customColor == null &&
          (colorIndex === index || (colorIndex == null && index === 0));
        return (
          <button
            key={color}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={selected}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPickIndex(index)}
            className={`grid ${hit} place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
          >
            <span
              className={`${dot} rounded-full ${
                selected && !menu ? "ring-2 ring-content/80" : ""
              }`}
              style={{
                background: color,
                ...(selected && menu
                  ? {
                      boxShadow: `0 0 0 2px var(--color-background-base), 0 0 0 4px ${color}`,
                    }
                  : {}),
              }}
            />
          </button>
        );
      })}
      <button
        type="button"
        title={t("picker.color.custom")}
        aria-label={t("picker.color.custom")}
        aria-expanded={customPickerOpen}
        aria-pressed={customColor != null}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onToggleCustom}
        className={`grid ${hit} place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
      >
        <span
          className={`grid ${dot} place-items-center overflow-hidden rounded-full ${
            pipetteActive && !menu ? "ring-2 ring-content/80" : ""
          }`}
          style={
            customColor
              ? {
                  background: customColor,
                  ...(pipetteActive && menu
                    ? {
                        boxShadow: `0 0 0 2px var(--color-background-base), 0 0 0 4px ${customColor}`,
                      }
                    : {}),
                }
              : {
                  background:
                    "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)",
                  ...(pipetteActive && menu
                    ? {
                        boxShadow:
                          "0 0 0 2px var(--color-background-base), 0 0 0 4px var(--color-accent)",
                      }
                    : {}),
                }
          }
        >
          {!customColor ? (
            <Pipette
              className={`${size === "lg" ? "size-3.5" : menu ? "size-2.5" : "size-2"} text-white drop-shadow-sm`}
              aria-hidden="true"
              strokeWidth={2.25}
            />
          ) : null}
        </span>
      </button>
    </div>
  );
}

export function ColorPickerPopover({
  value,
  onChange,
  className,
  bare = false,
}: ColorPickerPopoverProps) {
  const { t } = useLocale();
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const hsvRef = useRef(hsv);
  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  // A pointer can be released outside the window, or the picker can be closed
  // mid-drag. Either way the window listeners must not outlive the gesture.
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);

  useEffect(() => {
    const hex = normalizeHex(value);
    const current = hsvRef.current;
    if (hsvToHex(current.h, current.s, current.v) === hex) return;
    const next = hexToHsv(hex);
    hsvRef.current = next;
    setHsv(next);
  }, [value]);

  const applyHsv = useCallback(
    (updater: Hsv | ((prev: Hsv) => Hsv)) => {
      // Never call `onChange` from inside a state updater: React invokes
      // updaters twice in Strict Mode, which would notify the parent twice.
      // The ref keeps consecutive pointer moves in one frame based on the
      // latest value without an impure updater.
      const next =
        typeof updater === "function" ? updater(hsvRef.current) : updater;
      hsvRef.current = next;
      setHsv(next);
      onChange(hsvToHex(next.h, next.s, next.v));
    },
    [onChange],
  );

  const onHexInput = (raw: string) => {
    const trimmed = raw.trim();
    if (!HEX_COLOR.test(trimmed)) return;
    const hex = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
    const next = hexToHsv(hex);
    hsvRef.current = next;
    setHsv(next);
    onChange(normalizeHex(hex));
  };

  const onSvPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = svRef.current;
    if (!el) return;
    stopDrag.current?.();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    const update = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      const s = clamp01((clientX - rect.left) / rect.width) * 100;
      const v = (1 - clamp01((clientY - rect.top) / rect.height)) * 100;
      applyHsv((prev) => ({ ...prev, s, v }));
    };

    update(event.clientX, event.clientY);
    const onMove = (e: PointerEvent) => update(e.clientX, e.clientY);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (stopDrag.current === onUp) stopDrag.current = null;
    };
    stopDrag.current = onUp;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const onHuePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = hueRef.current;
    if (!el) return;
    stopDrag.current?.();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    const update = (clientX: number) => {
      const rect = el.getBoundingClientRect();
      const h = clamp01((clientX - rect.left) / rect.width) * 360;
      applyHsv((prev) => ({ ...prev, h }));
    };

    update(event.clientX);
    const onMove = (e: PointerEvent) => update(e.clientX);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (stopDrag.current === onUp) stopDrag.current = null;
    };
    stopDrag.current = onUp;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const preview = hsvToHex(hsv.h, hsv.s, hsv.v);
  const hueColor = hsvToHex(hsv.h, 100, 100);

  return (
    <div
      className={
        bare
          ? (className ?? "")
          : `rounded-lg border border-content/10 bg-background-base p-2 ${className ?? "mt-2"}`
      }
    >
      <div
        ref={svRef}
        role="slider"
        aria-label={t("picker.color.saturation")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.s)}
        className="relative h-28 w-full cursor-crosshair touch-none rounded-md"
        style={{
          backgroundColor: hueColor,
          backgroundImage:
            "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
        }}
        onPointerDown={onSvPointer}
      >
        <span
          className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            background: preview,
          }}
        />
      </div>

      <div
        ref={hueRef}
        role="slider"
        aria-label={t("picker.color.hue")}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        className="relative mt-2 h-3 w-full cursor-ew-resize touch-none rounded-full"
        style={{
          background:
            "linear-gradient(to right, hsl(0 100% 50%), hsl(30 100% 50%), hsl(60 100% 50%), hsl(90 100% 50%), hsl(120 100% 50%), hsl(150 100% 50%), hsl(180 100% 50%), hsl(210 100% 50%), hsl(240 100% 50%), hsl(270 100% 50%), hsl(300 100% 50%), hsl(330 100% 50%), hsl(360 100% 50%))",
        }}
        onPointerDown={onHuePointer}
      >
        <span
          className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-black/10 bg-white shadow-[0_1px_4px_rgba(0,0,0,.45)]"
          style={{ left: `${(hsv.h / 360) * 100}%` }}
        />
      </div>

      <div className="mt-2 flex items-center gap-2">
        <span
          className="size-7 shrink-0 rounded-md border border-content/10"
          style={{ background: preview }}
          aria-hidden
        />
        <input
          type="text"
          value={preview}
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          aria-label={t("picker.color.hex")}
          onChange={(e) => onHexInput(e.target.value)}
          className="min-w-0 flex-1 rounded-md border border-content/10 bg-content/5 px-2 py-1 font-mono text-[12px] text-content outline-none ring-accent/40 focus:ring-1"
        />
      </div>
    </div>
  );
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
