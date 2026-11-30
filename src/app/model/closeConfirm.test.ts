import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ackCloseConfirm,
  closeConfirmRequest,
  requestCloseConfirm,
} from "./closeConfirm";

afterEach(() => {
  vi.useRealTimers();
});

describe("requestCloseConfirm", () => {
  it("exposes the message and settles with the answer", async () => {
    const promise = requestCloseConfirm("Close this window?");
    const request = closeConfirmRequest();
    expect(request?.message).toBe("Close this window?");
    ackCloseConfirm(request!.id);
    request!.settle("background");
    await expect(promise).resolves.toBe("background");
    expect(closeConfirmRequest()).toBeNull();
  });

  it("carries the quit choice through unchanged", async () => {
    const promise = requestCloseConfirm("Close this window?");
    closeConfirmRequest()!.settle("quit");
    await expect(promise).resolves.toBe("quit");
  });

  it("reports a cancelled answer separately from a silent webview", async () => {
    const promise = requestCloseConfirm("Close this window?");
    ackCloseConfirm(closeConfirmRequest()!.id);
    closeConfirmRequest()!.settle("cancel");
    // A cancel is an answer: the caller must not open the native dialog.
    await expect(promise).resolves.toBe("cancel");
  });

  it("falls back when no webview answers in time", async () => {
    vi.useFakeTimers();
    const promise = requestCloseConfirm("Close this window?", 2000);
    vi.advanceTimersByTime(2000);
    await expect(promise).resolves.toBeNull();
    expect(closeConfirmRequest()).toBeNull();
  });

  it("keeps waiting for the user once the dialog painted", async () => {
    vi.useFakeTimers();
    const promise = requestCloseConfirm("Close this window?", 2000);
    ackCloseConfirm(closeConfirmRequest()!.id);
    vi.advanceTimersByTime(10_000);
    let settled = false;
    void promise.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    closeConfirmRequest()!.settle(null);
    await expect(promise).resolves.toBeNull();
  });
});
