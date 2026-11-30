import { describe, expect, it } from "vitest";
import {
  CLI_ERRORS,
  CLI_NAMESPACE,
  cliNamespace,
  signatureOf,
} from "./cliProtocol";

describe("cliNamespace", () => {
  it("accepts the control and app namespaces", () => {
    expect(cliNamespace("control")).toBe(CLI_NAMESPACE.control);
    expect(cliNamespace("app")).toBe(CLI_NAMESPACE.app);
  });

  it("throws the exact unknown namespace error", () => {
    expect(() => cliNamespace("console")).toThrowError(
      new Error("Unknown CLI namespace"),
    );
  });
});

describe("signatureOf", () => {
  it("is stable for the same action and input", () => {
    expect(signatureOf("sessions.send", { prompt: "hi" })).toBe(
      signatureOf("sessions.send", { prompt: "hi" }),
    );
  });

  it("changes with the action or the input", () => {
    const base = signatureOf("sessions.send", { prompt: "hi" });
    expect(signatureOf("sessions.draft", { prompt: "hi" })).not.toBe(base);
    expect(signatureOf("sessions.send", { prompt: "bye" })).not.toBe(base);
  });
});

describe("CLI_ERRORS", () => {
  it("keeps the protocol messages the CLI contract relies on", () => {
    expect(CLI_ERRORS).toEqual({
      unknownNamespace: "Unknown CLI namespace",
      unavailableSession: "This session cannot use the KernelCode app CLI",
      receiptConflict: "Request ID was already used with different input",
    });
  });
});
