import { describe, expect, it } from "vitest";
import {
  HTML_PREVIEW_CSP,
  buildHtmlPreviewDocument,
  isHtmlPath,
} from "./htmlPreview";

const theme = {
  scheme: "light" as const,
  vars: {
    "--background": "#ffffff",
    "--foreground": "#111111",
    "--font-sans": "Inter, sans-serif",
  },
};

describe("isHtmlPath", () => {
  it.each([
    "/repo/page.html",
    "/repo/page.htm",
    "/repo/PAGE.HTML",
    "relative/Page.Htm",
  ])("renders %s", (path) => {
    expect(isHtmlPath(path)).toBe(true);
  });

  it.each([
    "/repo/page.html.md",
    "/repo/page.txt",
    "/repo/page",
    "/repo/.html",
    "/repo/page.htmx",
  ])("leaves %s to the editor", (path) => {
    expect(isHtmlPath(path)).toBe(false);
  });
});

describe("HTML preview document", () => {
  it("injects the policy right after the doctype, before the page's head", () => {
    const page = buildHtmlPreviewDocument(
      "<!doctype html><html><head><title>Relatório</title></head><body><h1>Oi</h1></body></html>",
      theme,
    );

    expect(page.startsWith("<!doctype html><meta")).toBe(true);
    expect(page.indexOf("Content-Security-Policy")).toBeLessThan(
      page.indexOf("<title>"),
    );
    expect(page.indexOf("<meta")).toBeLessThan(page.indexOf("<html>"));
    expect(page).toContain("default-src 'none'");
    expect(page).toContain(HTML_PREVIEW_CSP);
    expect(page).toContain("<h1>Oi</h1>");
  });

  it("injects at the start of a page with no doctype", () => {
    const withHtml = buildHtmlPreviewDocument(
      "<html lang='pt'><body>x</body></html>",
      theme,
    );
    expect(withHtml.startsWith("<meta")).toBe(true);
    expect(withHtml).toContain("<html lang='pt'>");

    const fragment = buildHtmlPreviewDocument("<p>solto</p>", theme);
    expect(fragment.startsWith("<meta")).toBe(true);
    expect(fragment).toContain("<p>solto</p>");
  });

  it("never lands inside a comment that mentions a head tag", () => {
    const page = buildHtmlPreviewDocument(
      "<!doctype html><!-- <head> --><html><head><title>x</title></head></html>",
      theme,
    );
    expect(page.indexOf("<meta")).toBeLessThan(page.indexOf("<!--"));
  });

  it("keeps a BOM ahead of the doctype", () => {
    const page = buildHtmlPreviewDocument("\uFEFF<!doctype html><body>x</body>", theme);
    expect(page.startsWith("\uFEFF<!doctype html><meta")).toBe(true);
  });

  it("skips comments before the doctype", () => {
    const page = buildHtmlPreviewDocument(
      "<!-- <head> -->\n<!doctype html><html><head><title>x</title></head></html>",
      theme,
    );
    expect(page.startsWith("<!-- <head> -->\n<!doctype html><meta")).toBe(true);
  });

  it("injects into a fragment that only has a doctype", () => {
    const page = buildHtmlPreviewDocument("<!DOCTYPE html><body>x</body>", theme);
    expect(page.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(page.indexOf("<meta")).toBeLessThan(page.indexOf("<body>"));
  });

  it("injects past a long run of comments before the doctype", () => {
    const comments = Array.from(
      { length: 200 },
      () => "<!-- filler <head> -->",
    ).join("\n");
    const page = buildHtmlPreviewDocument(
      `${comments}\n<!doctype html><body>x</body>`,
      theme,
    );
    expect(page.indexOf("<meta")).toBeGreaterThan(page.lastIndexOf("-->"));
    expect(page.indexOf("<meta")).toBeLessThan(page.indexOf("<body>"));
  });

  it("applies the app theme as concrete page variables", () => {
    const page = buildHtmlPreviewDocument("<html><head></head><body></body></html>", theme);
    expect(page).toContain("color-scheme:light");
    expect(page).toContain("--background:#ffffff");
    expect(page).toContain("--font-sans:Inter, sans-serif");
  });

  it("sanitizes a theme value so it cannot close the style element", () => {
    const page = buildHtmlPreviewDocument("<html><head></head><body></body></html>", {
      scheme: "dark",
      vars: { "--background": "red;}</style><script>alert(1)</script>" },
    });
    expect(page).not.toContain("<script>alert(1)");
    expect(page.match(/<\/style>/g)).toHaveLength(1);
  });

  it("keeps links inert without a privileged open-link message", () => {
    const page = buildHtmlPreviewDocument(
      "<html><body><a href='https://example.com'>x</a></body></html>",
      theme,
    );
    expect(page).toContain("preventDefault");
    expect(page).not.toContain("postMessage");
    expect(page).not.toContain("kernelcode:open-link");
  });
});
