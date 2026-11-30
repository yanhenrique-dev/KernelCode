import { describe, expect, it } from "vitest";
import { OptimisticValue } from "./optimisticPrefs";

describe("OptimisticValue", () => {
  it("loads a value wholesale", () => {
    const state = new OptimisticValue({ a: 1, b: 2 });
    state.load({ a: 9, b: 8 });
    expect(state.value).toEqual({ a: 9, b: 8 });
  });

  it("reverts the latest write back to the previous value", () => {
    const state = new OptimisticValue({ n: 1 });
    const ticket = state.write({ n: 2 });
    expect(state.value).toEqual({ n: 2 });
    expect(state.revert(ticket)).toEqual({ n: 1 });
    expect(state.value).toEqual({ n: 1 });
  });

  it("ignores a revert superseded by a newer write", () => {
    const state = new OptimisticValue({ n: 1 });
    const first = state.write({ n: 2 });
    const second = state.write({ n: 3 });
    // The older save fails after the newer one landed: state must stay at 3.
    expect(state.revert(first)).toBeUndefined();
    expect(state.value).toEqual({ n: 3 });
    // The newest save failing restores what preceded it.
    expect(state.revert(second)).toEqual({ n: 2 });
    expect(state.value).toEqual({ n: 2 });
  });

  it("a revert does not reopen the door for stale tickets", () => {
    const state = new OptimisticValue({ n: 1 });
    const ticket = state.write({ n: 2 });
    expect(state.revert(ticket)).toEqual({ n: 1 });
    // The ticket was already consumed by reverting; replaying it must not
    // move the value backwards past the restore.
    expect(state.revert(ticket)).toBeUndefined();
    expect(state.value).toEqual({ n: 1 });
  });

  it("handles an out-of-order failure after a revert landed", () => {
    const state = new OptimisticValue({ n: 1 });
    const first = state.write({ n: 2 });
    const second = state.write({ n: 3 });
    expect(state.revert(second)).toEqual({ n: 2 });
    // The older write's failure arriving after the revert must not clobber.
    expect(state.revert(first)).toBeUndefined();
    expect(state.value).toEqual({ n: 2 });
  });
});
