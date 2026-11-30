# Releasing

KernelCode releases are built from a clean tag on `main`.

## Before tagging

```bash
pnpm install
pnpm run set-version <version>  # keep package, Cargo, Tauri, and docs in sync
pnpm run check:all
pnpm run test:browser          # when transcript or layout code changed
pnpm run build:linux
```

`build:linux` produces the `.deb` and the repacked AppImage under
`target/release/bundle/`. Verify that the AppImage starts on the host
WebKitGTK stack before publishing it.

## Tag and publish

```bash
git add -A
git commit -m "chore(release): <version>"
git tag -a v<version> -m "KernelCode <version>"
git push origin main
git push origin v<version>
```

Pushing the tag runs `.github/workflows/release.yml`, which builds the `.deb`
and the repacked AppImage, signs the AppImage, writes `latest.json`, and
publishes the GitHub release with:

- `KernelCode_<version>_amd64.AppImage`
- `KernelCode_<version>_amd64.AppImage.sig`
- `KernelCode_<version>_amd64.deb`
- `latest.json`

The workflow needs the `TAURI_SIGNING_PRIVATE_KEY` and
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` repository secrets. Keep the private key
and password outside the repository; losing them makes future updates
unverifiable for installed clients.

The updater endpoint in `src-tauri/tauri.conf.json` is
`https://github.com/yanhenrique-dev/KernelCode/releases/latest/download/latest.json`.
`scripts/repack-appimage.sh` re-signs the AppImage after repacking, because the
repack changes the bytes Tauri originally signed. `scripts/updater-manifest.mjs`
builds the manifest from the `.sig` file.

Use the matching `CHANGELOG.md` section as the release notes. Add the
Portuguese body to `releaseNotesI18n.ts` for a user-visible release; versions
without it fall back to the English changelog.

## Version consistency

`pnpm run check:docs` verifies `package.json`, `Cargo.toml`, `Cargo.lock`,
`src-tauri/tauri.conf.json`, the AppStream release, the README badge/status
table, `docs/index.html`, and the matching `CHANGELOG.md` section. Run it after
any version change.

The Portuguese presentation (`docs/apresentacao.html`) carries its own version
strings and is not covered by `check:docs`; update them manually when publishing.
