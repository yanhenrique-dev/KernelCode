//! Shell payloads installed or executed on the remote host.

use super::transport::HostPlatform;

pub(super) fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

pub fn bootstrap_script(_platform: HostPlatform) -> String {
    let template = include_str!("../remote_bootstrap.sh");
    let version = env!("CARGO_PKG_VERSION");
    // The package runs as a service on the user's machine, so it may only come
    // from the repository that builds it. Deriving the base from the manifest
    // keeps this from drifting back to a fork or a hand-copied URL.
    let url = format!(
        "{}/releases/download/v{version}",
        env!("CARGO_PKG_REPOSITORY")
    );
    // include_str! preserves checkout line endings, including Windows CRLF.
    template
        .replace("\r\n", "\n")
        .replace("@@VERSION@@", &shell_quote(version))
        .replace("@@RELEASE@@", &shell_quote(&url))
}

pub fn upgrade_script(_platform: HostPlatform, port: u16) -> String {
    let script = bootstrap_script(_platform);
    format!("KERNELCODE_HOST_FORCE_UPGRADE=1\nKERNELCODE_HOST_PORT={port}\n{script}")
}

pub fn pairing_script(_platform: HostPlatform, name: &str) -> String {
    format!(
        concat!(
            "set -eu\n",
            "ENTRY=\"$HOME/.kernelcode-host/bin/kernelcode-host\"\n",
            "\"$ENTRY\" pair --name {} --json\n",
        ),
        shell_quote(name)
    )
}
