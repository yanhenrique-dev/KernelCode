import {
  CHAT_BACKGROUND_OPACITY_MAX,
  CHAT_BACKGROUND_OPACITY_MIN,
  CHAT_BACKGROUND_SCOPE_DEFAULT,
  NEW_THREAD_BACKGROUND_EFFECT_DEFAULT,
  loadChatBackgroundAdjust,
  loadChatBackgroundEffectParams,
  loadChatBackgroundEmptyOpacity,
  loadChatBackgroundLayout,
  loadChatBackgroundSessionOpacity,
  loadChatBackgroundScope,
  NEW_THREAD_BACKGROUND_EFFECTS,
  type ChatBackgroundScope,
  type NewThreadBackgroundEffect,
} from "../../settings/model/appearance";
import {
  isFutureChatBackgroundConfig,
  mergeChatBackgroundConfig,
  normalizeChatBackgroundConfig,
  type BackgroundAdjust,
  type BackgroundEffectMotion,
  type BackgroundFit,
  type BackgroundSource,
  type ChatBackgroundConfig,
} from "../../settings/model/chatBackground/config";
import { toBackgroundAdjust } from "../../settings/model/chatBackground/adjust";
import { readJson, writeJson } from "../../../shared/lib/storage";


const KEY = "kernelcode:project-chat-backgrounds";

export const PROJECT_CHAT_BACKGROUND_CHANGED =
  "kernelcode:project-chat-background-changed";

export type ProjectChatBackground = {
  path: string;
  opacity: number;
  scope: ChatBackgroundScope;
};

export type ProjectChatBackgroundSettings = {
  /** What the project paints; `path` is kept for image-only callers. */
  source?: BackgroundSource;
  path: string;
  emptyOpacity: number;
  sessionOpacity: number;
  scope: ChatBackgroundScope;
  effect: NewThreadBackgroundEffect;
  fit?: BackgroundFit;
  zoom?: number;
  focal?: { x: number; y: number };
  mirror?: boolean;
  adjust?: BackgroundAdjust;
  effectParams?: Record<string, number | string>;
  motion?: {
    kind: BackgroundEffectMotion;
    pauseWhenUnfocused: boolean;
  };
};

type StoredProjectChatBackground = Partial<ProjectChatBackground> & {
  emptyOpacity?: number;
  sessionOpacity?: number;
  effect?: NewThreadBackgroundEffect;
  config?: unknown;
};

let revision = Date.now();
let imageRevision = revision;

function clampOpacity(value: number): number {
  return Math.min(
    CHAT_BACKGROUND_OPACITY_MAX,
    Math.max(CHAT_BACKGROUND_OPACITY_MIN, value),
  );
}

function read(): Record<string, StoredProjectChatBackground> {
  const parsed = readJson<unknown>(KEY, {});
  return parsed && typeof parsed === "object"
    ? (parsed as Record<string, StoredProjectChatBackground>)
    : {};
}

function write(value: Record<string, StoredProjectChatBackground>) {
  writeJson(KEY, value);
}

function validScope(value: unknown): value is ChatBackgroundScope {
  return value === "empty" || value === "all";
}

function validEffect(value: unknown): value is NewThreadBackgroundEffect {
  return NEW_THREAD_BACKGROUND_EFFECTS.some((option) => option === value);
}

function storedOpacity(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? clampOpacity(value)
    : fallback;
}

export function loadProjectChatBackgroundSettings(
  project: string,
): ProjectChatBackgroundSettings | null {
  const stored = read()[project];
  if (!stored) return null;
  const config = normalizeChatBackgroundConfig(stored.config);
  const legacyPath = typeof stored.path === "string" ? stored.path.trim() : "";
  const source =
    config?.source && config.source.kind !== "none"
      ? config.source
      : legacyPath
        ? { kind: "image" as const, path: legacyPath }
        : null;
  if (!source) return null;
  const path = source.kind === "image" ? source.path : "";
  const legacyOpacity = storedOpacity(
    stored.opacity,
    loadChatBackgroundEmptyOpacity(),
  );
  const hasStoredOpacity =
    typeof stored.opacity === "number" && Number.isFinite(stored.opacity);
  const hasStoredEmptyOpacity =
    typeof stored.emptyOpacity === "number" &&
    Number.isFinite(stored.emptyOpacity);
  const legacyEmptyOpacity = storedOpacity(stored.emptyOpacity, legacyOpacity);
  const legacySessionOpacity = storedOpacity(
    stored.sessionOpacity,
    hasStoredEmptyOpacity
      ? legacyEmptyOpacity
      : hasStoredOpacity
        ? legacyOpacity
        : loadChatBackgroundSessionOpacity(),
  );
  const globalLayout = loadChatBackgroundLayout();
  const globalAdjust = loadChatBackgroundAdjust();
  return {
    source,
    path,
    emptyOpacity: config?.opacity?.empty ?? legacyEmptyOpacity,
    sessionOpacity: config?.opacity?.session ?? legacySessionOpacity,
    scope:
      config?.scope ??
      (validScope(stored.scope) ? stored.scope : loadChatBackgroundScope()),
    effect:
      config?.effect ??
      (validEffect(stored.effect)
        ? stored.effect
        : NEW_THREAD_BACKGROUND_EFFECT_DEFAULT),
    fit: config?.fit ?? globalLayout.fit,
    zoom: config?.zoom ?? globalLayout.zoom,
    focal: {
      x: config?.focal?.x ?? globalLayout.focal.x,
      y: config?.focal?.y ?? globalLayout.focal.y,
    },
    mirror: config?.mirror ?? globalLayout.mirror,
    adjust: toBackgroundAdjust({
      ...globalAdjust,
      ...(config?.adjust ?? {}),
      tint: config?.adjust?.tint ?? globalAdjust.tint,
    }),
    effectParams: config?.effectParams ?? loadChatBackgroundEffectParams(),
    motion: { kind: "none", pauseWhenUnfocused: true },
  };
}

export function saveProjectChatBackgroundSettings(
  project: string,
  value: ProjectChatBackgroundSettings,
  imageChanged = false,
) {
  const source =
    value.source ??
    (value.path.trim()
      ? ({ kind: "image" as const, path: value.path.trim() })
      : null);
  if (!project || !source || source.kind === "none") return;
  const path = source.kind === "image" ? source.path.trim() : "";
  if (source.kind === "image" && !path) return;
  const next = read();
  const stored = next[project];
  const emptyOpacity = clampOpacity(value.emptyOpacity);
  const sessionOpacity = clampOpacity(value.sessionOpacity);
  const scope = validScope(value.scope)
    ? value.scope
    : CHAT_BACKGROUND_SCOPE_DEFAULT;
  const effect = validEffect(value.effect)
    ? value.effect
    : NEW_THREAD_BACKGROUND_EFFECT_DEFAULT;
  const patch: ChatBackgroundConfig = {
    v: 1,
    source: source.kind === "image" ? { kind: "image", path } : source,
    opacity: { empty: emptyOpacity, session: sessionOpacity },
    scope,
    effect,
  };
  if (value.fit) patch.fit = value.fit;
  if (typeof value.zoom === "number" && Number.isFinite(value.zoom)) {
    patch.zoom = Math.min(4, Math.max(1, value.zoom));
  }
  if (value.focal) {
    patch.focal = {
      x: Math.min(1, Math.max(0, value.focal.x)),
      y: Math.min(1, Math.max(0, value.focal.y)),
    };
  }
  if (typeof value.mirror === "boolean") patch.mirror = value.mirror;
  if (value.adjust) {
    // Store only the fields the caller set so the rest keep inheriting.
    patch.adjust = normalizeChatBackgroundConfig({
      v: 1,
      adjust: value.adjust,
    })?.adjust;
  }
  if (value.effectParams) patch.effectParams = value.effectParams;
  if (value.motion) patch.motion = value.motion;
  const config = mergeChatBackgroundConfig(
    normalizeChatBackgroundConfig(stored?.config),
    patch,
  );
  next[project] = {
    path,
    emptyOpacity,
    sessionOpacity,
    scope,
    effect,
    // A future configuration is left untouched for the build that wrote it.
    config:
      stored && isFutureChatBackgroundConfig(stored.config)
        ? stored.config
        : config,
  };
  write(next);
  notifyProjectChatBackgroundChanged(imageChanged);
}

/** Image paths every stored project setting still points at. */
export function projectChatBackgroundImagePaths(): string[] {
  const paths = new Set<string>();
  for (const stored of Object.values(read())) {
    const source = normalizeChatBackgroundConfig(stored.config)?.source;
    if (source?.kind === "image") {
      paths.add(source.path);
      continue;
    }
    if (typeof stored.path === "string" && stored.path.trim()) {
      paths.add(stored.path.trim());
    }
  }
  return [...paths];
}

export function loadProjectChatBackground(
  project: string,
): ProjectChatBackground | null {
  const settings = loadProjectChatBackgroundSettings(project);
  if (!settings?.path) return null;
  return {
    path: settings.path,
    opacity: settings.emptyOpacity,
    scope: settings.scope,
  };
}

export function saveProjectChatBackground(
  project: string,
  value: ProjectChatBackground,
) {
  const path = value.path.trim();
  if (!project || !path) return;
  const next = read();
  const stored = next[project];
  const opacity = clampOpacity(value.opacity);
  const scope = validScope(value.scope)
    ? value.scope
    : CHAT_BACKGROUND_SCOPE_DEFAULT;
  const config: ChatBackgroundConfig = {
    v: 1,
    source: { kind: "image", path },
    opacity: { empty: opacity },
    scope,
  };
  next[project] = {
    path,
    opacity,
    scope,
    config:
      stored && isFutureChatBackgroundConfig(stored.config)
        ? stored.config
        : config,
  };
  write(next);
  notifyProjectChatBackgroundChanged();
}

export function clearProjectChatBackgroundSetting(project: string) {
  const next = read();
  if (!(project in next)) return;
  delete next[project];
  write(next);
  notifyProjectChatBackgroundChanged();
}

export function rebaseProjectChatBackgroundSetting(from: string, to: string) {
  if (!from || !to || from === to) return;
  const next = read();
  if (!(from in next)) return;
  if (!(to in next)) next[to] = next[from];
  delete next[from];
  write(next);
  notifyProjectChatBackgroundChanged();
}

export function notifyProjectChatBackgroundChanged(imageChanged = true): void {
  revision += 1;
  if (imageChanged) imageRevision += 1;
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PROJECT_CHAT_BACKGROUND_CHANGED));
}

export function projectChatBackgroundRevision(): number {
  return revision;
}

export function projectChatBackgroundImageRevision(): number {
  return imageRevision;
}

export function subscribeProjectChatBackground(
  listener: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PROJECT_CHAT_BACKGROUND_CHANGED, listener);
  return () =>
    window.removeEventListener(PROJECT_CHAT_BACKGROUND_CHANGED, listener);
}
