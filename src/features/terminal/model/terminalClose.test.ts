import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { newTerminalFile } from "../../workspace/model/layout";
import {
  dialogsCurrent,
  dialogsResetForTests,
  dialogsSettle,
} from "../../../shared/lib/dialogs";
import { confirmCloseTerminal, confirmCloseTerminals } from "./terminalClose";

// Dialog copy resolves through the app locale; pin English for these asserts.
vi.stubGlobal("navigator", { language: "en-US" });

const getPtyStatus = vi.fn();

vi.mock("../../../platform/tauri/pty", () => ({
  getPtyStatus: (...args: unknown[]) => getPtyStatus(...args),
}));

beforeEach(() => {
  getPtyStatus.mockReset();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("confirmCloseTerminal", () => {
  it("allows close when only the shell is foreground", async () => {
    dialogsResetForTests();
    const file = newTerminalFile("/repo");
    getPtyStatus.mockResolvedValue({ foreground: null });
    await expect(confirmCloseTerminal(file)).resolves.toBe(true);
    expect(getPtyStatus).toHaveBeenCalledWith(file.id);
    expect(dialogsCurrent()).toBeNull();
  });

  it("uses the app dialog for a running process and honours cancel", async () => {
    dialogsResetForTests();
    const file = newTerminalFile("/repo", "agent-terminal");
    getPtyStatus.mockResolvedValue({ foreground: "npm" });
    const done = confirmCloseTerminal(file);
    await vi.waitFor(() => expect(dialogsCurrent()).not.toBeNull());

    expect(dialogsCurrent()?.mode).toBe("confirm");
    expect(dialogsCurrent()?.text).toBe(
      '"npm" is still running in agent-terminal. Close this terminal anyway?',
    );
    dialogsSettle(false);
    await expect(done).resolves.toBe(false);
  });
});

describe("confirmCloseTerminals", () => {
  it("summarizes multiple running terminals in the app dialog", async () => {
    dialogsResetForTests();
    const first = newTerminalFile("/repo", "dev");
    const second = newTerminalFile("/repo", "test");
    getPtyStatus.mockImplementation(async (id: string) => {
      if (id === first.id) return { foreground: "vite" };
      if (id === second.id) return { foreground: "jest" };
      return { foreground: null };
    });
    const done = confirmCloseTerminals([first, second]);
    await vi.waitFor(() => expect(dialogsCurrent()).not.toBeNull());

    expect(dialogsCurrent()?.text).toBe(
      "These terminals are still running:\n• dev (vite)\n• test (jest)\n\nClose them anyway?",
    );
    dialogsSettle(true);
    await expect(done).resolves.toBe(true);
  });
});
