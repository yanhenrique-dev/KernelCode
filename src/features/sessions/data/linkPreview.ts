import { invoke } from "../../../platform/tauri/invoke";

export type UserLink = {
  url: string;
  host: string;
  displayUrl: string;
  githubWorkItem?: GithubWorkItemLink;
};

export type GithubWorkItemLink = {
  kind: "pr" | "issue";
  repo: string;
  number: number;
};

export type UserMessageLink = {
  link: UserLink;
  beforeText: string;
  afterText: string;
};

export type LinkPreviewMetadata = {
  title: string | null;
  faviconDataUrl: string | null;
};

const metadataCache = new Map<string, Promise<LinkPreviewMetadata>>();
const METADATA_CACHE_LIMIT = 200;

/** Find the first web URL and preserve the rest of the user's message. */
export function parseUserMessageLink(text: string): UserMessageLink | null {
  const match = /https?:\/\/[^\s<>"']+/i.exec(text);
  if (!match) return null;

  const value = trimUrlPunctuation(match[0]);
  const link = parseHttpUrl(value);
  if (!link) return null;

  return {
    link,
    beforeText: text.slice(0, match.index),
    afterText: text.slice(match.index + value.length),
  };
}

/** Kept as a small utility for callers that need the stricter exact-URL rule. */
export function parseStandaloneHttpUrl(text: string): UserLink | null {
  const value = text.trim();
  if (!value || /\s/.test(value)) return null;
  return parseHttpUrl(value);
}

function parseHttpUrl(value: string): UserLink | null {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    parsed.username ||
    parsed.password ||
    !parsed.hostname
  ) {
    return null;
  }

  const host = parsed.hostname.replace(/\.$/, "").toLowerCase();
  const displayHost = host.startsWith("www.") ? host.slice(4) : host;
  const suffix = `${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}${parsed.hash}`;
  const workItem = githubWorkItem(parsed, displayHost);

  return {
    url: parsed.href,
    host: displayHost,
    displayUrl: `${displayHost}${suffix}`,
    ...(workItem ? { githubWorkItem: workItem } : {}),
  };
}

function githubWorkItem(
  url: URL,
  displayHost: string,
): GithubWorkItemLink | null {
  if (displayHost !== "github.com") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 4) return null;
  const resource = parts[2]?.toLowerCase();
  if (resource !== "pull" && resource !== "issues") return null;
  const numberText = parts[3] ?? "";
  if (!/^[1-9]\d*$/.test(numberText)) return null;
  const number = Number(numberText);
  if (!Number.isSafeInteger(number)) return null;

  const owner = decodePathPart(parts[0] ?? "");
  const name = decodePathPart(parts[1] ?? "");
  if (!owner || !name || /[\s/]/.test(owner) || /[\s/]/.test(name)) return null;

  return {
    kind: resource === "pull" ? "pr" : "issue",
    repo: `${owner}/${name}`,
    number,
  };
}

function decodePathPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}

const TRAILING_PUNCTUATION = ".,!;:";

/**
 * Trim sentence punctuation and the unmatched closing-bracket suffix from a
 * matched URL. One forward pass counts every bracket, so a message ending in
 * thousands of `)` stays linear instead of rescanning a shrinking prefix.
 */
function trimUrlPunctuation(value: string): string {
  let end = value.length;
  while (end > 0 && TRAILING_PUNCTUATION.includes(value[end - 1])) end -= 1;

  let roundOpen = 0;
  let roundClose = 0;
  let squareOpen = 0;
  let squareClose = 0;
  let curlyOpen = 0;
  let curlyClose = 0;
  for (let index = 0; index < end; index += 1) {
    switch (value[index]) {
      case "(":
        roundOpen += 1;
        break;
      case ")":
        roundClose += 1;
        break;
      case "[":
        squareOpen += 1;
        break;
      case "]":
        squareClose += 1;
        break;
      case "{":
        curlyOpen += 1;
        break;
      case "}":
        curlyClose += 1;
        break;
    }
  }

  // Removing a closing bracket never changes another pair's counts, so the
  // single count pass above stays valid as `end` moves left.
  for (const [openingCount, closingCount, closing] of [
    [roundOpen, roundClose, ")"],
    [squareOpen, squareClose, "]"],
    [curlyOpen, curlyClose, "}"],
  ] as const) {
    let unmatched = closingCount - openingCount;
    while (unmatched > 0 && end > 0 && value[end - 1] === closing) {
      end -= 1;
      unmatched -= 1;
    }
  }
  return value.slice(0, end);
}

export function fetchLinkPreviewMetadata(
  url: string,
): Promise<LinkPreviewMetadata> {
  const cached = metadataCache.get(url);
  if (cached) return cached;

  const pending = invoke<LinkPreviewMetadata>("fetch_link_preview", { url });
  metadataCache.set(url, pending);
  if (metadataCache.size > METADATA_CACHE_LIMIT) {
    const oldest = metadataCache.keys().next().value;
    if (oldest !== undefined) metadataCache.delete(oldest);
  }
  pending.catch(() => metadataCache.delete(url));
  return pending;
}
