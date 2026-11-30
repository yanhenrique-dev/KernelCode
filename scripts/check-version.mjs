#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const packageVersion = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
).version;
if (!/^\d+\.\d+\.\d+$/.test(packageVersion)) {
  console.error(`package.json has an invalid version: ${packageVersion}`);
  process.exit(1);
}

const checks = [
  {
    file: "Cargo.toml",
    pattern: /^\[workspace\.package\][\s\S]*?^version = "([^"]+)"/m,
    label: "workspace package",
  },
  {
    file: "src-tauri/tauri.conf.json",
    pattern: /"version":\s*"([^"]+)"/,
    label: "Tauri bundle",
  },
  {
    file: "src-tauri/linux/com.kernelcode.desktop.metainfo.xml",
    pattern: /<release version="([^"]+)" date="[^"]+"\/>/,
    label: "AppStream release",
  },
  {
    file: "Cargo.lock",
    pattern: /name = "kernelcode"\nversion = "([^"]+)"/,
    label: "Cargo.lock",
  },
  {
    file: "README.md",
    pattern: /<code>v([^<]+)<\/code>/,
    label: "README badge",
  },
  {
    file: "README.md",
    pattern: /\| Version \| ([^|]+) \|/,
    label: "README status table",
  },
  {
    file: "docs/index.html",
    pattern: /<span class="nav-version">v([^<]+)<\/span>/,
    label: "project page nav",
  },
  {
    file: "docs/index.html",
    pattern: /Linux desktop · v([^<]+)<\/p>/,
    label: "project page hero",
  },
  {
    file: "docs/index.html",
    pattern: /<dd>([^<]+)<small>Desktop app/,
    label: "project page facts",
  },
  {
    file: "docs/index.html",
    pattern: /Version ([^ ]+) · MIT license/,
    label: "project page footer",
  },
];

const mismatches = [];

// The release recipe pastes the matching changelog section into the GitHub
// release, so a version without one would ship release notes that do not
// describe it. Keep this check before the optional ones: CHANGELOG.md is
// always present.
const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
if (!changelog.includes(`## [${packageVersion}]`)) {
  mismatches.push(
    `CHANGELOG.md: no "## [${packageVersion}]" section for the current version`,
  );
}

for (const check of checks) {
  // The landing page is tracked, but keep the guard for checkouts that only
  // have the source tree: a missing optional file is not a version mismatch.
  const path = join(root, check.file);
  if (!existsSync(path)) continue;
  const match = readFileSync(path, "utf8").match(check.pattern);
  const found = match?.[1]?.trim();
  if (!found) {
    mismatches.push(`${check.file}: ${check.label} not found`);
    continue;
  }
  if (found !== packageVersion) {
    mismatches.push(
      `${check.file}: ${check.label} is ${found}, expected ${packageVersion}`,
    );
  }
}

if (mismatches.length > 0) {
  console.error("Version check failed:");
  for (const mismatch of mismatches) console.error(`  ${mismatch}`);
  process.exit(1);
}

console.log(`version ${packageVersion} is consistent`);
