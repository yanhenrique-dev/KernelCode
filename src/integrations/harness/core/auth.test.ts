import { describe, expect, it } from "vitest";

import {
  isHarnessAuthError,
  latestTurnNeedsHarnessLogin,
} from "./auth";

describe("harness auth error detection", () => {
  it("recognizes provider authentication failures without matching unrelated errors", () => {
    expect(
      isHarnessAuthError(
        "Authentication required\n\nOpenCode is not signed in. Run `opencode auth login` in a terminal.",
      ),
    ).toBe(true);
    expect(isHarnessAuthError("Sign-in expired, please sign in again")).toBe(
      true,
    );
    expect(isHarnessAuthError("Provider request timed out")).toBe(false);
  });

  it("only carries an authentication failure through its current turn", () => {
    const error = {
      role: "system" as const,
      notice: "error" as const,
      text: "Authentication required for OpenCode.",
    };
    expect(latestTurnNeedsHarnessLogin([error])).toBe(true);
    expect(
      latestTurnNeedsHarnessLogin([
        error,
        { role: "user", text: "Retry this", notice: undefined },
      ]),
    ).toBe(false);
  });
});
