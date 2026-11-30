#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("usage: pnpm run set-version -- 0.1.1");
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

function replaceFirst(path, pattern, replacement) {
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  const next = text.replace(pattern, replacement);
  if (next === text) {
    console.error(`failed to update ${path}`);
    process.exit(1);
  }
  writeFileSync(path, next);
}

replaceFirst(
  join(root, "package.json"),
  /("version": ")[^"]+(")/,
  `$1${version}$2`,
);
// pnpm's lockfile does not record the root package version, so there is no
// lockfile to update on the JavaScript side.
replaceFirst(
  join(root, "Cargo.toml"),
  /(^\[workspace\.package\][\s\S]*?^version = ")[^"]+(")/m,
  `$1${version}$2`,
);
replaceFirst(
  join(root, "src-tauri/tauri.conf.json"),
  /("version": ")[^"]+(")/,
  `$1${version}$2`,
);
replaceFirst(
  join(root, "src-tauri/linux/com.kernelcode.desktop.metainfo.xml"),
  /(<release version=")[^"]+(" date=")[^"]+("\/>)/,
  `$1${version}$2${today}$3`,
);
replaceFirst(
  join(root, "Cargo.lock"),
  /(name = "kernelcode"\nversion = ")[^"]+(")/,
  `$1${version}$2`,
);
replaceFirst(
  join(root, "README.md"),
  /(<code>v)[^<]+(<\/code>)/,
  `$1${version}$2`,
);
replaceFirst(
  join(root, "README.md"),
  /(\| Version \| )[^|]+( \|)/,
  `$1${version}$2`,
);

console.log(`version ${version}`);
