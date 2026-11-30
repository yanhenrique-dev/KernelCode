import { afterEach, describe, expect, it } from "vitest";
import {
  confirmAction,
  confirmActionOrCancel,
  dialogsCurrent,
  dialogsResetForTests,
  dialogsSettle,
  showError,
} from "./dialogs";

afterEach(() => {
  dialogsResetForTests();
});

describe("dialog requests", () => {
  it("resolves the confirm choice through dialogsSettle", async () => {
    const promise = confirmAction("Delete this?");
    // openDialog runs synchronously, so the request is already current.
    expect(dialogsCurrent()).toMatchObject({
      mode: "confirm",
      kind: "warning",
      text: "Delete this?",
    });

    dialogsSettle(false);
    await expect(promise).resolves.toBe(false);
    expect(dialogsCurrent()).toBeNull();
  });

  it("passes custom button labels and titles through to the host", async () => {
    const promise = confirmAction("Delete this?", {
      okLabel: "Delete",
      title: "Careful",
    });
    expect(dialogsCurrent()).toMatchObject({
      okLabel: "Delete",
      title: "Careful",
    });
    dialogsSettle(true);
    await expect(promise).resolves.toBe(true);
  });

  it("keeps info confirms non-destructive", async () => {
    const promise = confirmAction("Proceed?", { kind: "info" });
    expect(dialogsCurrent()?.kind).toBe("info");
    dialogsSettle(false);
    await expect(promise).resolves.toBe(false);
  });

  it("turns showError into an alert request with the error text", async () => {
    const promise = showError(new Error("Boom"));
    expect(dialogsCurrent()).toMatchObject({
      mode: "alert",
      kind: "error",
      text: "Boom",
    });
    dialogsSettle(true);
    await expect(promise).resolves.toBeUndefined();
  });

  it("uses a plain string error as-is", async () => {
    const promise = showError("plain failure");
    expect(dialogsCurrent()?.text).toBe("plain failure");
    dialogsSettle(false);
    await expect(promise).resolves.toBeUndefined();
  });

  it("leaves the title empty so the host fills it from the locale", async () => {
    const promise = confirmAction("Delete this?");
    expect(dialogsCurrent()?.title).toBeUndefined();
    dialogsSettle(false);
    await expect(promise).resolves.toBe(false);
  });

  it("queues a later dialog behind the open one", async () => {
    const first = confirmAction("First");
    const second = confirmAction("Second");

    expect(dialogsCurrent()).toMatchObject({
      text: "First",
    });
    // The second call waits in the queue while the first dialog is up.
    expect(dialogsCurrent()?.text).toBe("First");

    dialogsSettle(true);
    await expect(first).resolves.toBe(true);
    expect(dialogsCurrent()?.text).toBe("Second");

    dialogsSettle(false);
    await expect(second).resolves.toBe(false);
    expect(dialogsCurrent()).toBeNull();
  });
});

describe("confirmActionOrCancel", () => {
  it("resolves as a cancel when no host settles the dialog", async () => {
    const promise = confirmActionOrCancel("Close anyway?", { timeoutMs: 5 });
    expect(dialogsCurrent()).toMatchObject({
      mode: "confirm",
      kind: "warning",
      text: "Close anyway?",
    });
    await expect(promise).resolves.toBe(false);
    expect(dialogsCurrent()).toBeNull();
  });

  it("keeps the host's answer when it arrives before the watchdog", async () => {
    const promise = confirmActionOrCancel("Close anyway?", { timeoutMs: 100 });
    dialogsSettle(true);
    await expect(promise).resolves.toBe(true);
    expect(dialogsCurrent()).toBeNull();
  });

  it("drops a queued fallback without leaving a stale dialog behind", async () => {
    const first = confirmAction("First");
    const second = confirmActionOrCancel("Second", { timeoutMs: 5 });
    dialogsSettle(true);
    await expect(first).resolves.toBe(true);
    expect(dialogsCurrent()?.text).toBe("Second");

    await expect(second).resolves.toBe(false);
    expect(dialogsCurrent()).toBeNull();

    const third = confirmAction("Third");
    expect(dialogsCurrent()?.text).toBe("Third");
    dialogsSettle(true);
    await expect(third).resolves.toBe(true);
  });
});
