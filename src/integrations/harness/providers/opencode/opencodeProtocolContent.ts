import type { Attachment } from "../../../../features/sessions/model/session";
import {
  attachmentPath,
  attachmentPathText,
  isVisionImage,
  promptText,
} from "../../../../features/sessions/model/attachments";
import type { HarnessEvent } from "../../core/types";
import { titleCaseSlug } from "../../core/providerNames";
import { loadLocale, t as translate } from "../../../../shared/lib/locale";
import type { OpenCodePart } from "./opencodeProtocolCore";

const tr = (
  key: Parameters<typeof translate>[1],
  vars?: Record<string, string | number>,
) => translate(loadLocale(), key, vars);

export function toFileUrl(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const abs = normalized.startsWith("/") ? normalized : `/${normalized}`;
  return `file://${abs.split("/").map(encodeURIComponent).join("/")}`;
}

export type OpenCodePromptPart =
  | { type: "text"; text: string }
  | { type: "file"; mime: string; filename: string; url: string };

/**
 * OpenCode forwards native file parts to the selected model provider. Keep
 * those parts to formats its provider adapters consistently support; local
 * files of every other type remain available to the agent through their path.
 */
export function toOpenCodePromptParts(
  text: string,
  attachments: Attachment[] | undefined,
): OpenCodePromptPart[] {
  const body = promptText(text, attachments ?? []);
  const textParts = body ? [body] : [];
  const parts: Array<{
    type: "file";
    mime: string;
    filename: string;
    url: string;
  }> = [];
  for (const attachment of attachments ?? []) {
    const mime = attachment.mimeType.trim().toLowerCase();
    if (!mime.startsWith("text/") && !isVisionImage(mime)) {
      textParts.push(attachmentPathText(attachment));
      continue;
    }
    const url =
      !attachment.path && attachment.data
        ? `data:${attachment.mimeType};base64,${attachment.data}`
        : toFileUrl(attachmentPath(attachment));
    parts.push({
      type: "file",
      mime: attachment.mimeType,
      filename: attachment.name,
      url,
    });
  }
  return [
    ...(textParts.length > 0
      ? [{ type: "text" as const, text: textParts.join("\n\n") }]
      : []),
    ...parts,
  ];
}

export function mergeOpenCodeAssistantText(
  previousText: string | undefined,
  nextText: string,
): { latestText: string; deltaToEmit: string } {
  const latestText =
    previousText &&
    previousText.length > nextText.length &&
    previousText.startsWith(nextText)
      ? previousText
      : nextText;
  return {
    latestText,
    deltaToEmit: latestText.slice(
      commonPrefixLength(previousText ?? "", latestText),
    ),
  };
}

export function appendOpenCodeAssistantTextDelta(
  previousText: string,
  delta: string,
): { nextText: string; deltaToEmit: string } {
  return { nextText: previousText + delta, deltaToEmit: delta };
}

function commonPrefixLength(left: string, right: string): number {
  let index = 0;
  while (
    index < left.length &&
    index < right.length &&
    left[index] === right[index]
  ) {
    index += 1;
  }
  return index;
}

export function inferDefaultVariant(
  providerID: string,
  variants: string[],
): string | undefined {
  if (variants.length === 1) return variants[0];
  if (providerID === "anthropic" || providerID.startsWith("google")) {
    return variants.includes("high") ? "high" : undefined;
  }
  // Variants are reasoning levels on every provider (e.g. minimal/low/medium
  // /high/xhigh), so prefer medium, then high, regardless of provider.
  if (variants.includes("medium")) return "medium";
  if (variants.includes("high")) return "high";
  return undefined;
}

const VARIANT_LABELS: Record<string, string> = {
  none: "None",
  thinking: "Thinking",
  minimal: tr("model.variant.minimal"),
  low: "Low",
  medium: tr("model.variant.medium"),
  high: "High",
  xhigh: tr("model.variant.xhigh"),
  "extra-high": tr("model.variant.xhigh"),
  max: "Max",
  ultra: "Ultra",
};

const VARIANT_ORDER = [
  "none",
  "thinking",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "extra-high",
  "max",
  "ultra",
];

/**
 * Read a string lookup table by an untrusted key. A plain object also answers
 * to `Object.prototype` keys (`__proto__`, `constructor`), which would return a
 * non-string where callers expect a label or a tool kind.
 */
function lookupString(
  table: Readonly<Record<string, string>>,
  key: string,
): string | undefined {
  return Object.prototype.hasOwnProperty.call(table, key)
    ? table[key]
    : undefined;
}

/** Human label for an OpenCode variant value. */
export function openCodeVariantLabel(value: string): string {
  return (
    lookupString(VARIANT_LABELS, value) ??
    lookupString(VARIANT_LABELS, value.toLowerCase()) ??
    titleCaseSlug(value)
  );
}

/** Sort variant values from lowest to highest effort; unknown values sort last. */
export function sortOpenCodeVariants(values: string[]): string[] {
  const rank = (value: string): number => {
    const index = VARIANT_ORDER.indexOf(value.toLowerCase());
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  return [...values].sort((left, right) => {
    const delta = rank(left) - rank(right);
    return delta !== 0 ? delta : left.localeCompare(right);
  });
}

export function inferDefaultAgent(
  agents: Array<{ name: string }>,
): string | undefined {
  return (
    agents.find((agent) => agent.name === "build")?.name ?? agents[0]?.name
  );
}

export function textDeltaEvent(
  part: OpenCodePart,
  text: string,
): HarnessEvent | null {
  if (!text) return null;
  if (part.type === "reasoning") return { type: "reasoning.delta", text };
  return { type: "message.delta", text };
}
