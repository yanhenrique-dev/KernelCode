import { describe, expect, it } from "vitest";
import {
  CLI_RECEIPT_LIMIT,
  CliReceipts,
  receiptKey,
} from "./cliReceipts";

describe("receiptKey", () => {
  it("scopes a request ID to the session", () => {
    expect(receiptKey("session-1", "request-1")).toBe("session-1:request-1");
  });
});

describe("CliReceipts", () => {
  it("remembers, reads and forgets the matching promise", () => {
    const receipts = new CliReceipts();
    const promise = Promise.resolve("ok");
    receipts.remember("s:r", { signature: "sig", promise });

    expect(receipts.get("s:r")).toEqual({ signature: "sig", promise });
    expect(receipts.size).toBe(1);

    receipts.forget("s:r", Promise.resolve("other"));
    expect(receipts.size).toBe(1);

    receipts.forget("s:r", promise);
    expect(receipts.get("s:r")).toBeUndefined();
  });

  it("replaces a receipt for the same key without growing the table", () => {
    const receipts = new CliReceipts();
    receipts.remember("s:r", {
      signature: "first",
      promise: Promise.resolve(1),
    });
    receipts.remember("s:r", {
      signature: "second",
      promise: Promise.resolve(2),
    });

    expect(receipts.size).toBe(1);
    expect(receipts.get("s:r")?.signature).toBe("second");
  });

  it("evicts the oldest receipt past the 256 receipt cap", () => {
    const receipts = new CliReceipts();
    for (let index = 0; index < CLI_RECEIPT_LIMIT + 1; index += 1) {
      receipts.remember(`s:r${index}`, {
        signature: String(index),
        promise: Promise.resolve(index),
      });
    }

    expect(receipts.size).toBe(CLI_RECEIPT_LIMIT);
    expect(receipts.get("s:r0")).toBeUndefined();
    expect(receipts.get("s:r1")).toBeDefined();
    expect(receipts.get(`s:r${CLI_RECEIPT_LIMIT}`)).toBeDefined();
  });
});
