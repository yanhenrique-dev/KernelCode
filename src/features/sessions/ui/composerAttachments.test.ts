import { describe, expect, it } from "vitest";
import { composerAttachmentsSupported } from "./composerAttachments";

const base = { remote: false, remoteAttachments: false, harnessSupports: true };

describe("composerAttachmentsSupported", () => {
  it("keeps attachments for a normal local composer", () => {
    expect(composerAttachmentsSupported(base)).toBe(true);
  });

  it("refuses files the host will not carry, like the compact BTW sheet", () => {
    expect(
      composerAttachmentsSupported({ ...base, allowAttachments: false }),
    ).toBe(false);
  });

  it("keeps the remote feature flag authoritative", () => {
    const remote = { ...base, remote: true };
    expect(composerAttachmentsSupported(remote)).toBe(false);
    expect(
      composerAttachmentsSupported({ ...remote, remoteAttachments: true }),
    ).toBe(true);
  });
});
