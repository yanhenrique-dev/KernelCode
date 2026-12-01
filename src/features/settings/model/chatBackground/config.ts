import type {
  ChatBackgroundScope,
  NewThreadBackgroundEffect,
} from "../appearance";
import { readString, writeStringStrict } from "../storage";

export const CHAT_BACKGROUND_CONFIG_KEY = "kernelcode.chatBackgroundConfig";
export const CHAT_BACKGROUND_CONFIG_VERSION = 1;

export type BackgroundFit = "cover" | "contain" | "fill" | "tile" | "center";
export type BackgroundEffectMotion = "none" | "drift" | "noise" | "media";

export type BackgroundSource =
  | { kind: "image"; path: string }
  | { kind: "color"; value: string }
  | {
      kind: "gradient";
      type: "linear" | "radial" | "mesh";
      angle: number;
      stops: { at: number; color: string }[];
    }
  | { kind: "preset"; id: string }
  | { kind: "none" };

export type BackgroundAdjust = {
  blur?: number;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  tint?: { color: string; amount: number };
  vignette?: number;
  grain?: number;
};

export type ChatBackgroundConfig = {
  v: 1;
  source?: BackgroundSource;
  opacity?: { empty?: number; session?: number };
  scope?: ChatBackgroundScope;
  fade?: number;
  fit?: BackgroundFit;
  zoom?: number;
  focal?: { x?: number; y?: number };
  mirror?: boolean;
  adjust?: BackgroundAdjust;
  effect?: NewThreadBackgroundEffect;
  effectParams?: Record<string, number | string>;
  /** Keeps the artwork fixed to the workspace while a pane slides. */
  fixedOnSplit?: boolean;
  motion?: {
    kind?: BackgroundEffectMotion;
    pauseWhenUnfocused?: boolean;
  };
};

type ResolvedBackgroundAdjust = {
  blur: number;
  brightness: number;
  contrast: number;
  saturation: number;
  tint: { color: string; amount: number } | null;
  vignette: number;
  grain: number;
};

export const CHAT_BACKGROUND_OPACITY_MIN = 0.05;
export const CHAT_BACKGROUND_OPACITY_MAX = 0.65;
export const CHAT_BACKGROUND_OPACITY_DEFAULT = 0.42;
export const CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT =
  CHAT_BACKGROUND_OPACITY_DEFAULT;
export const CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT = 0.36;
export const CHAT_BACKGROUND_SCOPE_DEFAULT: ChatBackgroundScope = "all";
export const CHAT_BACKGROUND_FADE_DEFAULT = 1;
export const CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT = true;

export const CHAT_BACKGROUND_DEFAULTS = {
  opacity: {
    empty: CHAT_BACKGROUND_OPACITY_DEFAULT,
    session: CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT,
  },
  scope: "all" as ChatBackgroundScope,
  fade: CHAT_BACKGROUND_FADE_DEFAULT,
  fit: "cover" as BackgroundFit,
  zoom: 1,
  focal: { x: 0.5, y: 0.5 },
  mirror: false,
  adjust: {
    blur: 0,
    brightness: 1,
    contrast: 1,
    saturation: 1,
    tint: null,
    vignette: 0,
    grain: 0,
  } satisfies ResolvedBackgroundAdjust,
  effect: "none" as NewThreadBackgroundEffect,
  effectParams: {} as Record<string, number | string>,
  motion: { kind: "none" as BackgroundEffectMotion, pauseWhenUnfocused: true },
};

const EFFECTS: readonly NewThreadBackgroundEffect[] = [
  "none",
  "dither",
  "ascii",
  "halftone",
  "scanlines",
  "gradient-blur",
];

export type ChatBackgroundConfigRead =
  | {
      status: "missing" | "invalid" | "future";
      config: null;
    }
  | { status: "ok"; config: ChatBackgroundConfig };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bounded(value: unknown, min: number, max: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : undefined;
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function oneOf<T extends string>(
  value: unknown,
  options: readonly T[],
): T | undefined {
  return options.find((option) => option === value);
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function color(value: unknown) {
  return typeof value === "string" && HEX_COLOR.test(value)
    ? value.toLowerCase()
    : undefined;
}

function normalizeSource(value: unknown): BackgroundSource | undefined {
  if (!isRecord(value)) return undefined;
  if (value.kind === "none") return { kind: "none" };
  if (value.kind === "image") {
    const path = text(value.path);
    return path ? { kind: "image", path } : undefined;
  }
  if (value.kind === "color") {
    const normalized = color(value.value);
    return normalized ? { kind: "color", value: normalized } : undefined;
  }
  if (value.kind === "preset") {
    const id = text(value.id);
    return id ? { kind: "preset", id } : undefined;
  }
  if (value.kind !== "gradient") return undefined;
  const type = oneOf(value.type, ["linear", "radial", "mesh"] as const);
  if (!type) return undefined;
  const angle =
    typeof value.angle === "number" && Number.isFinite(value.angle)
      ? value.angle
      : 0;
  if (!Array.isArray(value.stops)) return undefined;
  const stops = value.stops
    .slice(0, 16)
    .map((stop) => {
      if (!isRecord(stop)) return null;
      const at = bounded(stop.at, 0, 1);
      const stopColor = color(stop.color);
      return at === undefined || !stopColor ? null : { at, color: stopColor };
    })
    .filter((stop): stop is { at: number; color: string } => stop !== null);
  return stops.length ? { kind: "gradient", type, angle, stops } : undefined;
}

function normalizeOpacity(value: unknown) {
  if (!isRecord(value)) return undefined;
  const empty = bounded(
    value.empty,
    CHAT_BACKGROUND_OPACITY_MIN,
    CHAT_BACKGROUND_OPACITY_MAX,
  );
  const session = bounded(
    value.session,
    CHAT_BACKGROUND_OPACITY_MIN,
    CHAT_BACKGROUND_OPACITY_MAX,
  );
  return empty === undefined && session === undefined
    ? undefined
    : { ...(empty === undefined ? {} : { empty }), ...(session === undefined ? {} : { session }) };
}

function normalizeFocal(value: unknown) {
  if (!isRecord(value)) return undefined;
  const x = bounded(value.x, 0, 1);
  const y = bounded(value.y, 0, 1);
  return x === undefined && y === undefined
    ? undefined
    : { ...(x === undefined ? {} : { x }), ...(y === undefined ? {} : { y }) };
}

function normalizeTint(value: unknown) {
  if (!isRecord(value)) return undefined;
  const tintColor = color(value.color);
  const amount = bounded(value.amount, 0, 1);
  return tintColor && amount !== undefined
    ? { color: tintColor, amount }
    : undefined;
}

function normalizeAdjust(value: unknown): BackgroundAdjust | undefined {
  if (!isRecord(value)) return undefined;
  const next: BackgroundAdjust = {};
  const fields: [keyof BackgroundAdjust, number, number][] = [
    ["blur", 0, 40],
    ["brightness", 0.5, 1.5],
    ["contrast", 0.5, 1.5],
    ["saturation", 0, 2],
    ["vignette", 0, 1],
    ["grain", 0, 1],
  ];
  for (const [key, min, max] of fields) {
    const parsed = bounded(value[key], min, max);
    if (parsed !== undefined) (next as Record<string, unknown>)[key] = parsed;
  }
  const tint = normalizeTint(value.tint);
  if (tint) next.tint = tint;
  return Object.keys(next).length ? next : undefined;
}

function normalizeEffectParams(value: unknown) {
  if (!isRecord(value)) return undefined;
  const next: Record<string, number | string> = {};
  for (const [key, entry] of Object.entries(value).slice(0, 32)) {
    if (typeof entry === "string") next[key] = entry;
    else if (typeof entry === "number" && Number.isFinite(entry)) {
      next[key] = entry;
    }
  }
  return Object.keys(next).length ? next : undefined;
}

function normalizeMotion(value: unknown) {
  if (!isRecord(value)) return undefined;
  const next: NonNullable<ChatBackgroundConfig["motion"]> = {};
  const kind = oneOf(value.kind, ["none", "drift", "noise", "media"] as const);
  if (kind) next.kind = kind;
  if (typeof value.pauseWhenUnfocused === "boolean") {
    next.pauseWhenUnfocused = value.pauseWhenUnfocused;
  }
  return Object.keys(next).length ? next : undefined;
}

/** Drops invalid fields instead of rejecting the whole configuration. */
export function normalizeChatBackgroundConfig(
  value: unknown,
): ChatBackgroundConfig | null {
  if (!isRecord(value) || value.v !== CHAT_BACKGROUND_CONFIG_VERSION) {
    return null;
  }
  const config: ChatBackgroundConfig = { v: 1 };
  const source = normalizeSource(value.source);
  if (source) config.source = source;
  const opacity = normalizeOpacity(value.opacity);
  if (opacity) config.opacity = opacity;
  const scope = oneOf(value.scope, ["empty", "all"] as const);
  if (scope) config.scope = scope;
  const fade = bounded(value.fade, 0, 1);
  if (fade !== undefined) config.fade = fade;
  const fit = oneOf(value.fit, [
    "cover",
    "contain",
    "fill",
    "tile",
    "center",
  ] as const);
  if (fit) config.fit = fit;
  const zoom = bounded(value.zoom, 1, 4);
  if (zoom !== undefined) config.zoom = zoom;
  const focal = normalizeFocal(value.focal);
  if (focal) config.focal = focal;
  if (typeof value.mirror === "boolean") config.mirror = value.mirror;
  const adjust = normalizeAdjust(value.adjust);
  if (adjust) config.adjust = adjust;
  const effect = oneOf(value.effect, EFFECTS);
  if (effect) config.effect = effect;
  const effectParams = normalizeEffectParams(value.effectParams);
  if (effectParams) config.effectParams = effectParams;
  if (typeof value.fixedOnSplit === "boolean") {
    config.fixedOnSplit = value.fixedOnSplit;
  }
  const motion = normalizeMotion(value.motion);
  if (motion) config.motion = motion;
  return config;
}

export function isFutureChatBackgroundConfig(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.v === "number" &&
    value.v > CHAT_BACKGROUND_CONFIG_VERSION
  );
}

export function parseChatBackgroundConfig(
  raw: string | null,
): ChatBackgroundConfigRead {
  if (raw == null || !raw.trim()) return { status: "missing", config: null };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { status: "invalid", config: null };
  }
  if (isFutureChatBackgroundConfig(value)) {
    return { status: "future", config: null };
  }
  const config = normalizeChatBackgroundConfig(value);
  return config
    ? { status: "ok", config }
    : { status: "invalid", config: null };
}

export function readChatBackgroundConfig(): ChatBackgroundConfigRead {
  return parseChatBackgroundConfig(readString(CHAT_BACKGROUND_CONFIG_KEY));
}

/** A future configuration is never overwritten by this version. */
export function writeChatBackgroundConfig(
  config: ChatBackgroundConfig,
): boolean {
  const stored = readChatBackgroundConfig();
  if (stored.status === "future") return false;
  const normalized = normalizeChatBackgroundConfig(config);
  if (!normalized) return false;
  try {
    writeStringStrict(CHAT_BACKGROUND_CONFIG_KEY, JSON.stringify(normalized));
  } catch {
    return false;
  }
  return true;
}

/** Merges nested objects by key; `source` is atomic. */
export function mergeChatBackgroundConfig(
  base: ChatBackgroundConfig | null,
  patch: ChatBackgroundConfig,
): ChatBackgroundConfig {
  const next: ChatBackgroundConfig = { ...base, ...patch, v: 1 };
  if (base?.source !== undefined || patch.source !== undefined) {
    next.source = patch.source ?? base?.source;
  }
  for (const key of [
    "opacity",
    "focal",
    "adjust",
    "motion",
    "effectParams",
  ] as const) {
    const before = base?.[key];
    const after = patch[key];
    if (before === undefined && after === undefined) continue;
    (next as Record<string, unknown>)[key] = { ...before, ...after };
  }
  // An absent `tint` keeps the stored one; a present `undefined` means the
  // caller reset it and the base value must not come back.
  if (patch.adjust && "tint" in patch.adjust) {
    const merged = { ...next.adjust };
    if (patch.adjust.tint === undefined) delete merged.tint;
    else merged.tint = patch.adjust.tint;
    next.adjust = Object.keys(merged).length ? merged : undefined;
  }
  return next;
}
