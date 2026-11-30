import { afterEach, describe, expect, it } from "vitest";
import type { CacheSnapshot } from "virtua";
import {
  clearTranscriptWindowCaches,
  readTranscriptWindowCache,
  writeTranscriptWindowCache,
} from "./transcriptWindowCache";

const snapshot = (size: number): CacheSnapshot => [[size], 320];

afterEach(() => clearTranscriptWindowCaches());

describe("transcript window measurement cache", () => {
  it("round-trips a snapshot for the same item count", () => {
    writeTranscriptWindowCache("session-1", 20, snapshot(120));
    expect(readTranscriptWindowCache("session-1", 20)).toEqual(snapshot(120));
  });

  it("rejects a snapshot taken from a different item count", () => {
    writeTranscriptWindowCache("session-1", 20, snapshot(120));
    expect(readTranscriptWindowCache("session-1", 21)).toBeUndefined();
  });

  it("ignores a missing key", () => {
    writeTranscriptWindowCache(undefined, 20, snapshot(120));
    expect(readTranscriptWindowCache(undefined, 20)).toBeUndefined();
  });

  it("refreshes the entry instead of duplicating the key", () => {
    writeTranscriptWindowCache("session-1", 20, snapshot(120));
    writeTranscriptWindowCache("session-1", 20, snapshot(240));
    expect(readTranscriptWindowCache("session-1", 20)).toEqual(snapshot(240));
  });

  it("evicts the oldest entries beyond the limit", () => {
    for (let index = 0; index < 33; index += 1) {
      writeTranscriptWindowCache(`session-${index}`, 20, snapshot(index));
    }
    expect(readTranscriptWindowCache("session-0", 20)).toBeUndefined();
    expect(readTranscriptWindowCache("session-32", 20)).toEqual(snapshot(32));
  });
});
