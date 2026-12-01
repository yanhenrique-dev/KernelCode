import {
  mergeChatBackgroundConfig,
  normalizeChatBackgroundConfig,
  readChatBackgroundConfig,
  writeChatBackgroundConfig,
  type ChatBackgroundConfig,
  type ChatBackgroundConfigRead,
} from "./config";
import { readString, removeString } from "../storage";

/**
 * The pre-v1 localStorage keys are migrated into the canonical document once.
 * The canonical document always wins; the old keys are only a fallback for
 * users updating from an older version.
 */
const LEGACY_KEYS = {
  path: "kernelcode.chatBackgroundPath",
  opacity: "kernelcode.chatBackgroundOpacity",
  emptyOpacity: "kernelcode.chatBackgroundEmptyOpacity",
  sessionOpacity: "kernelcode.chatBackgroundSessionOpacity",
  scope: "kernelcode.chatBackgroundScope",
  fade: "kernelcode.chatBackgroundFade",
  effect: "kernelcode.newThreadBackgroundEffect",
} as const;

const OLD_KEYS = Object.values(LEGACY_KEYS);

function forgetOldKeys() {
  for (const key of OLD_KEYS) removeString(key);
}

function legacyText(key: string): string | undefined {
  const value = readString(key)?.trim();
  return value ? value : undefined;
}

/** Parses a legacy number without inventing a default for invalid input. */
function legacyNumber(key: string): number | undefined {
  const raw = readString(key);
  if (raw == null || !raw.trim()) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Builds a v1 document from the old keys. Invalid values are handed to the
 * normalizer, which drops individual fields instead of rejecting the whole
 * document. Never invents values for keys that were not stored.
 */
function readLegacyConfig(): ChatBackgroundConfig | null {
  if (!OLD_KEYS.some((key) => readString(key) !== null)) return null;

  const candidate: Record<string, unknown> = { v: 1 };
  const path = legacyText(LEGACY_KEYS.path);
  if (path) candidate.source = { kind: "image", path };

  const opacity: { empty?: number; session?: number } = {};
  const globalOpacity = legacyNumber(LEGACY_KEYS.opacity);
  if (globalOpacity !== undefined) {
    opacity.empty = globalOpacity;
    opacity.session = globalOpacity;
  }
  const emptyOpacity = legacyNumber(LEGACY_KEYS.emptyOpacity);
  if (emptyOpacity !== undefined) opacity.empty = emptyOpacity;
  const sessionOpacity = legacyNumber(LEGACY_KEYS.sessionOpacity);
  if (sessionOpacity !== undefined) opacity.session = sessionOpacity;
  if (Object.keys(opacity).length) candidate.opacity = opacity;

  const scope = legacyText(LEGACY_KEYS.scope);
  if (scope) candidate.scope = scope;
  const fade = legacyNumber(LEGACY_KEYS.fade);
  if (fade !== undefined) candidate.fade = fade;
  const effect = legacyText(LEGACY_KEYS.effect);
  if (effect) candidate.effect = effect;

  return normalizeChatBackgroundConfig(candidate);
}

type GlobalChatBackground = {
  config: ChatBackgroundConfig;
  status: ChatBackgroundConfigRead["status"];
};

export function loadGlobalChatBackground(): GlobalChatBackground {
  const stored = readChatBackgroundConfig();
  if (stored.status === "ok") {
    forgetOldKeys();
    return { config: stored.config, status: stored.status };
  }
  // A newer version wrote the canonical document: it must not be replaced by
  // data from the old keys.
  if (stored.status === "future") {
    forgetOldKeys();
    return { config: { v: 1 }, status: stored.status };
  }

  const migrated = readLegacyConfig();
  if (!migrated) {
    forgetOldKeys();
    return { config: { v: 1 }, status: stored.status };
  }

  // `writeChatBackgroundConfig` cannot see a quota failure, so confirm the
  // document reads back before deleting the only copy of the old values.
  writeChatBackgroundConfig(migrated);
  const confirmed = readChatBackgroundConfig();
  if (confirmed.status === "ok") {
    forgetOldKeys();
    return { config: confirmed.config, status: "ok" };
  }
  return { config: migrated, status: "ok" };
}

/** Replaces the whole document; a future version is never overwritten. */
export function replaceGlobalChatBackground(
  config: ChatBackgroundConfig,
): ChatBackgroundConfig | null {
  const normalized = normalizeChatBackgroundConfig(config);
  if (!normalized || !writeChatBackgroundConfig(normalized)) return null;
  return normalized;
}

/**
 * Merges a change into the canonical document. Returns `null` when the
 * document could not be written, so the caller does not treat a dropped
 * preference as saved.
 */
export function saveGlobalChatBackground(
  patch: ChatBackgroundConfig,
): ChatBackgroundConfig | null {
  const next = mergeChatBackgroundConfig(
    loadGlobalChatBackground().config,
    patch,
  );
  return writeChatBackgroundConfig(next) ? next : null;
}
