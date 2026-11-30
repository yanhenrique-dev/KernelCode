import { describe, expect, it } from "vitest";
import { isEmojiOnlyMessage, isSingleEmoji } from "./emojiMessage";

describe("isEmojiOnlyMessage", () => {
  it.each(["🔥", " 🔥 ", "👍🏽", "❤️", "👨‍👩‍👧", "🇬🇧", "1️⃣", "🔥 🔥🔥"])(
    "takes %j as a reaction",
    (text) => expect(isEmojiOnlyMessage(text)).toBe(true),
  );

  it.each(["", "   ", "🔥 nice", "ok", "123", "#", "🔥🔥🔥🔥", ":)"])(
    "keeps %j in a bubble",
    (text) => expect(isEmojiOnlyMessage(text)).toBe(false),
  );
});

describe("isSingleEmoji", () => {
  it.each(["🔥", " 👍🏽 ", "❤️", "👨‍👩‍👧", "🇬🇧", "1️⃣"])(
    "takes one reaction %j",
    (text) => expect(isSingleEmoji(text)).toBe(true),
  );

  it.each(["", "🔥🔥", "🔥 nice", "🇬🇧🔥", ":)"])(
    "keeps %j out of the single-reaction path",
    (text) => expect(isSingleEmoji(text)).toBe(false),
  );
});
