import { basename } from "../../../shared/lib/paths";

/** Resolved app theme passed to a preview page: concrete colors, not `var()`. */
export type HtmlPreviewTheme = {
  scheme: "dark" | "light";
  vars: Record<string, string>;
};

/**
 * The page may run its own inline scripts, so charts and prototypes work, but
 * it cannot fetch data, frame, submit forms or leave the sandbox. Remote
 * images stay allowed: they are content, and the origin cannot read the reply.
 */
export const HTML_PREVIEW_CSP = [
  "default-src 'none'",
  "img-src data: blob: https:",
  "style-src 'unsafe-inline'",
  "script-src 'unsafe-inline'",
  "font-src data:",
  "media-src data: blob:",
  "connect-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "worker-src blob:",
].join("; ");

const WEB_URL = /^https?:\/\//i;
const THEME_VARIABLE = /^--[a-z0-9-]+$/;
const CSP_META = `<meta http-equiv="Content-Security-Policy" content="${HTML_PREVIEW_CSP}">`;

/**
 * Runs first in the page. External links leave for the OS browser through the
 * app; the preview itself never navigates. `isTrusted` keeps a page script
 * from posting the message on its own, and the frame has to hold focus too.
 */
const LINK_SCRIPT = `<script>(function(){
document.addEventListener("click",function(event){
var target=event.target;
var anchor=target&&target.closest?target.closest("a[href]"):null;
if(!anchor)return;
var url;
try{url=new URL(anchor.getAttribute("href"),document.baseURI);}catch(error){return;}
if(url.protocol!=="http:"&&url.protocol!=="https:")return;
event.preventDefault();
if(event.isTrusted)parent.postMessage({type:"kernelcode:open-link",url:url.href},"*");
},true);
})();</script>`;

/** Whether the file pane can render this path as a page. */
export function isHtmlPath(path: string): boolean {
  const name = basename(path).toLowerCase();
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return false;
  const extension = name.slice(dot);
  return extension === ".html" || extension === ".htm";
}

/**
 * The URL a preview page asked to open, or `null` when the message is not a
 * link a reader just clicked. The page can post this message itself, so the
 * frame identity and focus decide, not the page's claim.
 */
export function previewLinkUrl(
  data: unknown,
  sourceMatches: boolean,
  frameHasFocus: boolean,
): string | null {
  if (!sourceMatches || !frameHasFocus) return null;
  if (typeof data !== "object" || data === null) return null;
  if (!("type" in data) || !("url" in data)) return null;
  const { type, url } = data;
  if (type !== "kernelcode:open-link" || typeof url !== "string") return null;
  return WEB_URL.test(url) ? url : null;
}

/**
 * The file's own markup untouched, with the CSP, the app theme and the link
 * handler injected ahead of the page so nothing it runs can come before them.
 * The parser moves the injection into the head, which keeps it valid on
 * fragments and on pages whose first markup is a comment or a `<head>` inside
 * one.
 */
export function buildHtmlPreviewDocument(
  source: string,
  theme: HtmlPreviewTheme,
): string {
  const injection = `${CSP_META}${themeStyle(theme)}${LINK_SCRIPT}`;
  const at = insertionPoint(source);
  return `${source.slice(0, at)}${injection}${source.slice(at)}`;
}

function themeStyle(theme: HtmlPreviewTheme): string {
  const declarations = Object.entries(theme.vars)
    .filter(([name]) => THEME_VARIABLE.test(name))
    .map(([name, value]) => `${name}:${sanitizeCssValue(value)}`)
    .join(";");
  return (
    `<style>:root{color-scheme:${theme.scheme};${declarations}}` +
    "html{background:var(--background);color:var(--foreground);" +
    "font-family:var(--font-sans)}</style>"
  );
}

/** A computed color never needs `;{}<>`; dropping them keeps it inside `:root`. */
function sanitizeCssValue(value: string): string {
  return value.replace(/[;{}<>]/g, "");
}

/**
 * Just past the doctype, skipping leading space and comments first, so it
 * never switches to quirks mode. Falls back to after the BOM.
 */
function insertionPoint(source: string): number {
  const bom = source.startsWith("\uFEFF") ? 1 : 0;
  let index = bom;
  for (;;) {
    // Scan in place: slicing the remaining page once per comment is quadratic
    // on markup with a long comment run.
    while (index < source.length && /\s/.test(source[index])) index += 1;
    if (!source.startsWith("<!--", index)) break;
    const end = source.indexOf("-->", index + 4);
    if (end < 0) break;
    index = end + 3;
  }
  const doctype = /^<!doctype[^>]*>/i.exec(source.slice(index));
  return doctype ? index + doctype[0].length : bom;
}
