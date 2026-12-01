import { harden } from "rehype-harden";
import { defaultRehypePlugins, defaultRemarkPlugins } from "streamdown";
import type { Pluggable, PluggableList } from "unified";
import { boundedCode } from "../../files/editor/codeHighlightPlugin";
import { createLazyMermaidPlugin } from "../../files/editor/mermaidPlugin";
import { remarkWorkspaceFileLinks } from "../../files/model/markdownFileLinks";
import { INBOX_MEDIA_PREFIXES } from "../../inbox/data/inboxMedia";
import {
  rehypeHoldImageSources,
  rehypeRestoreImageSources,
} from "./documentImageSources";
import { rehypeHardBreaks } from "./hardBreaks";
import { rehypeWordFade } from "./wordFade";

export const MERMAID_BASE_CONFIG = {
  startOnLoad: false,
  securityLevel: "strict",
  suppressErrorRendering: true,
} as const;

export const mermaid = createLazyMermaidPlugin({
  config: {
    ...MERMAID_BASE_CONFIG,
    theme: "dark",
  },
});

export const MARKDOWN_PLUGINS = { code: boundedCode, mermaid };

const MARKDOWN_HARDEN: Pluggable = [
  harden,
  {
    // MarkdownImage remains the final allowlist. The wildcard lets app-owned
    // relative note URLs reach that component without changing link parsing.
    allowedImagePrefixes: ["*"],
    allowedLinkPrefixes: ["*"],
    allowDataImages: true,
    imageBlockPolicy: "remove" as const,
  },
];

const MARKDOWN_REHYPE_PLUGINS: PluggableList = [
  defaultRehypePlugins.raw,
  defaultRehypePlugins.sanitize,
  MARKDOWN_HARDEN,
];

// A project document keeps its image paths as written for MarkdownImage, which
// resolves them and keeps them inside the project.
const DOCUMENT_REHYPE_PLUGINS: PluggableList = [
  defaultRehypePlugins.raw,
  defaultRehypePlugins.sanitize,
  rehypeHoldImageSources,
  MARKDOWN_HARDEN,
  rehypeRestoreImageSources,
];

const INBOX_MEDIA_REHYPE_PLUGINS: PluggableList = [
  defaultRehypePlugins.raw,
  defaultRehypePlugins.sanitize,
  [
    harden,
    {
      defaultOrigin: "https://inbox.invalid",
      allowedImagePrefixes: INBOX_MEDIA_PREFIXES,
      allowedLinkPrefixes: ["*"],
      allowDataImages: true,
      imageBlockPolicy: "remove" as const,
    },
  ],
];

// A reply that streams renders its words as spans that fade in as they land.
const FADING_MARKDOWN_REHYPE_PLUGINS: PluggableList = [
  ...MARKDOWN_REHYPE_PLUGINS,
  rehypeWordFade,
];

const FADING_INBOX_MEDIA_REHYPE_PLUGINS: PluggableList = [
  ...INBOX_MEDIA_REHYPE_PLUGINS,
  rehypeWordFade,
];

const FADING_DOCUMENT_REHYPE_PLUGINS: PluggableList = [
  ...DOCUMENT_REHYPE_PLUGINS,
  rehypeWordFade,
];

export function markdownRemarkPlugins(cwd?: string): PluggableList {
  return [
    ...Object.values(defaultRemarkPlugins),
    [remarkWorkspaceFileLinks, { cwd }],
  ];
}

export function markdownRehypePlugins({
  fading,
  remoteMedia,
  isDocument,
  hardBreaks,
}: {
  fading: boolean;
  remoteMedia: boolean;
  isDocument: boolean;
  hardBreaks?: boolean;
}): PluggableList {
  const baseRehypePlugins = fading
    ? remoteMedia
      ? FADING_INBOX_MEDIA_REHYPE_PLUGINS
      : isDocument
        ? FADING_DOCUMENT_REHYPE_PLUGINS
        : FADING_MARKDOWN_REHYPE_PLUGINS
    : remoteMedia
      ? INBOX_MEDIA_REHYPE_PLUGINS
      : isDocument
        ? DOCUMENT_REHYPE_PLUGINS
        : MARKDOWN_REHYPE_PLUGINS;
  // Hard breaks go last, so nothing after them undoes them, and after the word
  // fade, whose word spans would otherwise hide the newlines from them.
  return hardBreaks
    ? [...baseRehypePlugins, rehypeHardBreaks]
    : baseRehypePlugins;
}
