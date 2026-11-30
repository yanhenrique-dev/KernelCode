import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ModalPanel } from "./Modal";

describe("ModalPanel", () => {
  it("names the dialog and close action", () => {
    const markup = renderToStaticMarkup(
      createElement(ModalPanel, {
        title: "Example",
        description: "A reusable shell",
        onClose: vi.fn(),
        children: "Body",
      }),
    );

    expect(markup).toContain('role="dialog"');
    expect(markup).toContain("modal-panel");
    expect(markup).toContain("Example");
    expect(markup).toContain("A reusable shell");
    expect(markup).toContain("Body");
  });

  it("can preserve an accessible title with a minimal visual header", () => {
    const markup = renderToStaticMarkup(
      createElement(ModalPanel, {
        title: "Authentication required",
        description: "Sign in to continue.",
        minimalHeader: true,
        onClose: vi.fn(),
        children: "Provider login",
      }),
    );

    expect(markup).toContain('aria-label="Authentication required"');
    expect(markup).toContain("Authentication required");
    expect(markup).toContain("Provider login");
  });

  it("gives every dialog the same close affordance", () => {
    const full = renderToStaticMarkup(
      createElement(ModalPanel, {
        title: "Example",
        onClose: vi.fn(),
        children: "Body",
      }),
    );
    const minimal = renderToStaticMarkup(
      createElement(ModalPanel, {
        title: "Example",
        minimalHeader: true,
        onClose: vi.fn(),
        children: "Body",
      }),
    );
    expect(full).toContain('aria-label="Close"');
    expect(minimal).toContain('aria-label="Close"');
  });

  it("hides the close button when the dialog owns its own exit", () => {
    const markup = renderToStaticMarkup(
      createElement(ModalPanel, {
        title: "Example",
        hideClose: true,
        onClose: vi.fn(),
        children: "Body",
      }),
    );
    expect(markup).not.toContain('aria-label="Close"');
  });
});
