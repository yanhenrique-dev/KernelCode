// @vitest-environment happy-dom
import { expect, it } from "vitest";
import type { Translate } from "../../../shared/lib/locale";
import { formatWorkingDuration } from "./TranscriptTurnStatus";

const tr: Translate = (key) => key;

it("rolls a long working turn into hours and minutes", () => {
  expect(
    formatWorkingDuration(
      (73 * 60 + 8) * 1000,
      "DeepSeek V4.1 Flash",
      false,
      tr,
    ),
  ).toBe(
    "DeepSeek V4.1 Flash transcript.working transcript.duration_for 1h 13m",
  );
});

it("keeps seconds while the turn is under an hour", () => {
  expect(formatWorkingDuration(72_000, "X", false, tr)).toBe(
    "X transcript.working transcript.duration_for 1m 12s",
  );
});
