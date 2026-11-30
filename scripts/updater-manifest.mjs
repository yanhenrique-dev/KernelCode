#!/usr/bin/env node
// Build the Tauri updater manifest for a GitHub release.
//
// The updater reads `latest.json` from the stable endpoint configured in
// `tauri.conf.json`. GitHub Releases serves the asset at a stable URL, so the
// same manifest works for stable and beta feeds.
import { readFileSync, writeFileSync } from "node:fs";

function usage() {
  console.error(
    "usage: node scripts/updater-manifest.mjs --version <x.y.z> --tag <vX.Y.Z> --asset <file> --signature <file.sig> [--repo owner/name] [--output latest.json]",
  );
  process.exit(2);
}

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) usage();
  return value;
}

const version = option("--version");
const tag = option("--tag");
const asset = option("--asset");
const signaturePath = option("--signature");
const repo = option("--repo", "yanhenrique-dev/KernelCode");
const output = option("--output", "latest.json");

if (!version || !tag || !asset || !signaturePath) usage();
if (!/^\d+\.\d+\.\d+([-.+][0-9A-Za-z.+-]+)?$/.test(version)) {
  throw new Error(`invalid version: ${version}`);
}
if (!tag.startsWith("v")) throw new Error(`tag must start with v: ${tag}`);

const signature = readFileSync(signaturePath, "utf8").trim();
if (!signature) throw new Error(`empty signature: ${signaturePath}`);

const manifest = {
  version,
  pub_date: new Date().toISOString(),
  platforms: {
    "linux-x86_64": {
      signature,
      url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(asset)}`,
    },
  },
};

writeFileSync(output, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${output} for ${repo} ${tag} (${asset})`);
