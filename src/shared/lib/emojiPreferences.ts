import type { SkinTone } from "frimousse";

/** Skin tones the picker offers; skin-tone pieces are not emoji on their own. */
export const EMOJI_SKIN_TONES: Exclude<SkinTone, "none">[] = [
  "light",
  "medium-light",
  "medium",
  "medium-dark",
  "dark",
];

const RECENT_KEY = "kernelcode.recentEmoji";
const SKIN_TONE_KEY = "kernelcode.emojiSkinTone";
const RECENT_MAX = 16;

/** Emoji picked lately, newest first. */
export function loadRecentEmoji(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(value)
      ? value
          .filter((item): item is string => typeof item === "string")
          .slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}

/** Moves a pick to the front of the recents and returns the new list. */
export function rememberEmoji(emoji: string): string[] {
  const next = [
    emoji,
    ...loadRecentEmoji().filter((item) => item !== emoji),
  ].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Recents are a convenience; a full or blocked store just forgets them.
  }
  return next;
}

export function loadEmojiSkinTone(): SkinTone {
  try {
    const value = localStorage.getItem(SKIN_TONE_KEY);
    return value && (EMOJI_SKIN_TONES as string[]).includes(value)
      ? (value as SkinTone)
      : "none";
  } catch {
    return "none";
  }
}

export function saveEmojiSkinTone(tone: SkinTone): void {
  try {
    if (tone === "none") localStorage.removeItem(SKIN_TONE_KEY);
    else localStorage.setItem(SKIN_TONE_KEY, tone);
  } catch {
    // Falls back to the default tone next time.
  }
}
