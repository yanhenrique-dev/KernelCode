// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareNewThreadBackgroundEffect } from "./newThreadBackgroundEffects";

type Message = { kind: string; id: number; [key: string]: unknown };

class FakeWorker {
  static instances: FakeWorker[] = [];
  static respondToRender = false;
  onmessage: ((event: MessageEvent) => void) | null = null;
  messages: Message[] = [];
  respondToRender = false;

  constructor() {
    this.respondToRender = FakeWorker.respondToRender;
    FakeWorker.instances.push(this);
  }

  postMessage(message: Message) {
    this.messages.push(message);
    if (message.kind === "load") {
      queueMicrotask(() => this.onmessage?.({ data: { id: message.id } } as MessageEvent));
    } else if (message.kind === "render" && this.respondToRender) {
      queueMicrotask(() =>
        this.onmessage?.({
          data: { id: message.id, result: new Blob(["rendered"]) },
        } as MessageEvent),
      );
    }
  }

  terminate() {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  FakeWorker.instances = [];
  FakeWorker.respondToRender = false;
});

describe("background worker cancellation", () => {
  it("posts a cancel message, rejects with AbortError and keeps the source reusable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(8),
    }));
    vi.stubGlobal("Worker", FakeWorker);

    const sourceKey = `/background-abort-${Date.now()}.png?v=1`;
    const src = "asset://localhost/background-abort.png?v=1";
    const controller = new AbortController();
    const pending = prepareNewThreadBackgroundEffect(
      sourceKey,
      src,
      "dither",
      false,
      { signal: controller.signal },
    );

    await vi.waitFor(() => {
      expect(
        FakeWorker.instances[0]?.messages.some(
          (message) => message.kind === "render",
        ),
      ).toBe(true);
    });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(FakeWorker.instances[0].messages).toContainEqual(
      expect.objectContaining({ kind: "cancel" }),
    );

    FakeWorker.instances[0].respondToRender = true;
    const blob = await prepareNewThreadBackgroundEffect(
      sourceKey,
      src,
      "dither",
      false,
    );
    expect(await blob.text()).toBe("rendered");
  });

  it("detaches the abort listener once a render settles", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(8),
      }),
    );
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.respondToRender = true;
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    const sourceKey = `/background-teardown-${Date.now()}.png?v=1`;

    const blob = await prepareNewThreadBackgroundEffect(
      sourceKey,
      "asset://localhost/background-teardown.png?v=1",
      "dither",
      false,
      { signal: controller.signal },
    );

    expect(await blob.text()).toBe("rendered");
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  });
});
