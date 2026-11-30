import bundledChangelog from "../../../../CHANGELOG.md?raw";
import { loadLocale, t as enT, type LocaleKey, type Translate } from "../../../shared/lib/locale";

/** Release notes render outside React, so the locale resolves imperatively. */
const trNow: Translate = (key, vars) => enT(loadLocale(), key, vars);

export type ReleaseNotesTabSource = {
  version: string;
};

export type ReleaseNotesDocument = {
  source: ReleaseNotesTabSource;
  markdown: string;
};

const SECTION_KEYS: Record<string, LocaleKey> = {
  added: "release.section.added",
  changed: "release.section.changed",
  fixed: "release.section.fixed",
  removed: "release.section.removed",
  deprecated: "release.section.deprecated",
  security: "release.section.security",
  documentation: "release.section.documentation",
};

/** Translate the changelog's section headings without touching its prose. */
export function localizeReleaseNotes(
  markdown: string,
  tr: Translate = trNow,
): string {
  return markdown.replace(
    /^### (Added|Changed|Fixed|Removed|Deprecated|Security|Documentation)\s*$/gm,
    (line, label: string) => {
      const key = SECTION_KEYS[label.toLowerCase()];
      return key ? `### ${tr(key)}` : line;
    },
  );
}

export function releaseNotesTitle(version: string): string {
  return `${trNow("release.notes.title")} ${version}`;
}

export function releaseNotesForVersion(
  version: string,
  changelog: string = bundledChangelog,
): ReleaseNotesDocument | null {
  const normalized = version.trim();
  if (!normalized || normalized === "Unreleased") return null;

  const escapedVersion = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const heading = new RegExp(
    `^## \\[${escapedVersion}\\](?: - \\d{4}-\\d{2}-\\d{2})?\\r?$`,
    "gm",
  );
  const match = heading.exec(changelog);
  if (!match) return null;

  const nextHeading = /^## /gm;
  nextHeading.lastIndex = match.index + match[0].length;
  const next = nextHeading.exec(changelog);
  const markdown = changelog.slice(match.index, next?.index).trimEnd();

  return {
    source: { version: normalized },
    markdown,
  };
}

export function releaseNotesMarkdown(
  source: ReleaseNotesTabSource,
  changelog: string = bundledChangelog,
): string | null {
  return releaseNotesForVersion(source.version, changelog)?.markdown ?? null;
}

export type ReleaseNotesPresentation = {
  version: string;
  date: string | null;
  markdown: string;
};

/** Changelog body for the What's new modal: version heading lives in the chrome. */
export function presentReleaseNotes(
  version: string,
  changelog: string = bundledChangelog,
): ReleaseNotesPresentation | null {
  const release = releaseNotesForVersion(version, changelog);
  if (!release) return null;

  const escapedVersion = release.source.version.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&",
  );
  const heading = new RegExp(
    `^## \\[${escapedVersion}\\](?: - (\\d{4}-\\d{2}-\\d{2}))?\\r?\\n*`,
  );
  const match = heading.exec(release.markdown);

  return {
    version: release.source.version,
    date: match?.[1] ?? null,
    markdown: match
      ? release.markdown.slice(match[0].length).trimStart()
      : release.markdown,
  };
}

const MONTH_KEYS: readonly LocaleKey[] = [
  "release.month.jan",
  "release.month.feb",
  "release.month.mar",
  "release.month.apr",
  "release.month.may",
  "release.month.jun",
  "release.month.jul",
  "release.month.aug",
  "release.month.sep",
  "release.month.oct",
  "release.month.nov",
  "release.month.dec",
];

export function formatReleaseDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const month = MONTH_KEYS[Number(match[2]) - 1];
  if (!month) return iso;
  return `${Number(match[3])} ${trNow(month)} ${match[1]}`;
}
