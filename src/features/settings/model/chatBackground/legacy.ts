import {
  mergeChatBackgroundConfig,
  normalizeChatBackgroundConfig,
  readChatBackgroundConfig,
  writeChatBackgroundConfig,
  type ChatBackgroundConfig,
  type ChatBackgroundConfigRead,
} from "./config";
import { removeString } from "../storage";

/**
 * The pre-v1 localStorage keys are no longer read. They are deleted on sight
 * so an old value can never resurface as the current background.
 */
const OLD_KEYS = [
  "kernelcode.chatBackgroundPath",
  "kernelcode.chatBackgroundOpacity",
  "kernelcode.chatBackgroundEmptyOpacity",
  "kernelcode.chatBackgroundSessionOpacity",
  "kernelcode.chatBackgroundScope",
  "kernelcode.chatBackgroundFade",
  "kernelcode.newThreadBackgroundEffect",
] as const;

function forgetOldKeys() {
  for (const key of OLD_KEYS) removeString(key);
}

type GlobalChatBackground = {
  config: ChatBackgroundConfig;
  status: ChatBackgroundConfigRead["status"];
};

export function loadGlobalChatBackground(): GlobalChatBackground {
  const stored = readChatBackgroundConfig();
  forgetOldKeys();
  return {
    config: stored.status === "ok" ? stored.config : { v: 1 },
    status: stored.status,
  };
}

/** Replaces the whole document; a future version is never overwritten. */
export function replaceGlobalChatBackground(
  config: ChatBackgroundConfig,
): ChatBackgroundConfig | null {
  const normalized = normalizeChatBackgroundConfig(config);
  if (!normalized || !writeChatBackgroundConfig(normalized)) return null;
  return normalized;
}

/** Merges a change into the canonical document. */
export function saveGlobalChatBackground(
  patch: ChatBackgroundConfig,
): ChatBackgroundConfig {
  const next = mergeChatBackgroundConfig(
    loadGlobalChatBackground().config,
    patch,
  );
  writeChatBackgroundConfig(next);
  return next;
}
