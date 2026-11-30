# Linux installation

Build the x86_64 `.deb`, `.rpm`, or AppImage from this checkout. See [build from source](building.md) for the package commands. Install and sign in to [OpenCode](providers.md) before starting a session.

On its first launch, KernelCode creates `~/Desktop` when the account has no Desktop directory. The action is recorded in the app data directory, so deleting the folder later is not undone on the next start.

## Agent CLIs

KernelCode runs OpenCode as its agent runtime. OpenCode v2 (2.1.0 or newer) is required; v1 is not supported. Version 2.4.2 is the version covered by the captured-traffic tests; 2.3.2 and 2.1.4 fixtures still cover earlier event variants. Choose the default model in Settings → Providers. Install the v2 line with `curl -fsSL https://opencode.ai/v2/install | bash` or `npm i -g @opencode/cli@latest`; the `opencode-ai` npm package is v1.

| OpenCode version | State |
| --- | --- |
| v1, and v2 below 2.1.0 | refused |
| 2.1.0 to 2.1.3 | supported, untested |
| 2.1.4 | tested (historical event variants) |
| 2.3.2 | tested |
| 2.4.2 | tested (current target) |
| newer than 2.4.2 | allowed, with a warning |

KernelCode resolves the `opencode` binary from your PATH and common install directories. See [provider setup](providers.md#how-kernelcode-talks-to-opencode) for the checks and the upgrade process.

## Ubuntu / Debian packages

Install the built `.deb` with apt so its runtime dependencies are installed too:

```bash
sudo apt install ./KernelCode_*.deb
```

## Fedora / Enterprise Linux packages

On Fedora, or on an Enterprise Linux 10 system (registered RHEL, Rocky, Alma, CentOS Stream, Oracle), install the built `.rpm`. The `.rpm` declares its own runtime dependencies, so `dnf` pulls the WebKitGTK stack for you.

Fedora needs no extra repository step:

```bash
sudo dnf install ./KernelCode-*.rpm
```

Enterprise Linux 10 needs EPEL first, because `webkit2gtk4.1` is an EPEL package there. CRB is not needed to run KernelCode.

On Rocky, Alma, or CentOS Stream 10:

```bash
sudo dnf install -y epel-release
sudo dnf install ./KernelCode-*.rpm
```

On registered RHEL 10:

```bash
sudo dnf install -y https://dl.fedoraproject.org/pub/epel/epel-release-latest-10.noarch.rpm
sudo dnf install ./KernelCode-*.rpm
```

On Oracle Linux 10, `epel-release` does not enable `ol10_developer_EPEL`, which is the repository that provides WebKitGTK. Enable it before installing the rpm:

```bash
sudo dnf install -y oracle-epel-release-el10 dnf-plugins-core
sudo dnf config-manager --set-enabled ol10_developer_EPEL
sudo dnf install ./KernelCode-*.rpm
```

Build the `.rpm` on Enterprise Linux 10 so it loads on Fedora and EL 10. EL 9 and older are unsupported (`webkit2gtk4.1-devel` only exists in EPEL 10).

For native build dependencies and packaging commands, see [building from source](building.md#fedora--enterprise-linux-packages). Building on EL 10 also needs CRB; the repository’s setup helper enables it and EPEL automatically.

## AppImage

The AppImage needs WebKitGTK 4.1 on the host, the same as the `.deb` and `.rpm`:

| Distribution | Host package |
| --- | --- |
| Debian / Ubuntu | `libwebkit2gtk-4.1-0` |
| Fedora / Enterprise Linux 10 | `webkit2gtk4.1` |
| Arch | `webkit2gtk-4.1` |

On Enterprise Linux 10, enable EPEL as described above before installing the host package. On Fedora, install WebKit if the launcher asks for it:

```bash
sudo dnf install webkit2gtk4.1
```

Keep the AppImage somewhere you can write to, such as `~/Applications`, so updates can replace it. In that directory, make it executable and run it:

```bash
chmod +x KernelCode_*.AppImage
./KernelCode_*.AppImage
```

`wl-clipboard` (`wl-paste`) is optional on Wayland. It is the primary reader for
pasted files and images; when it is not installed, the GTK3 clipboard reads the
same Wayland data-device offer, so file and image paste still works on GNOME and
KDE Wayland.

## Updates

The AppImage updates itself from **Settings → General** when an updater endpoint is configured. The `.deb` and `.rpm` update through apt or dnf: install a newer local package with the same command used above.

For updater endpoints and testing AppImage updates, see [release and updater details](building.md#beta-releases-and-updates).

## Troubleshooting on Fedora / Wayland

The AppImage uses the host WebKitGTK 4.1 stack and native Wayland, like the `.deb` and `.rpm`. Set `KERNELCODE_ALLOW_X11=1` with `GDK_BACKEND=x11` to keep the previous X11-forced behavior (for example NVIDIA plus Wayland):

```bash
KERNELCODE_ALLOW_X11=1 GDK_BACKEND=x11 ./KernelCode_*.AppImage
```

Older AppImages that bundled Ubuntu-built libraries aborted with `Could not create default EGL display: EGL_BAD_PARAMETER`; current builds do not.

Return to the [README](../README.md) for the project overview.
