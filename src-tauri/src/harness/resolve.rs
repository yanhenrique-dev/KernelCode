use super::{
    dirs_home, exec_capture, expand_home, isolate_child, mpsc, passwd_identity, terminate, thread,
    AppError, AppResult, Command, ConfiguredBinary, HarnessHost, HashMap, HashSet, Mutex, OnceLock,
    OpenCodeBinary, Path, PathBuf, State, Stdio, LOGIN_SHELL_TIMEOUT,
};

/// Resolve the OpenCode CLI (`opencode`).
#[tauri::command]
pub(crate) async fn harness_resolve_opencode() -> AppResult<OpenCodeBinary> {
    // Resolving can read the login shell's PATH (up to LOGIN_SHELL_TIMEOUT),
    // so the blocking lookup runs on the blocking pool, not the async runtime.
    tauri::async_runtime::spawn_blocking(|| {
        resolve_opencode()
            .map(|path| OpenCodeBinary {
                path: path.to_string_lossy().into_owned(),
            })
            .ok_or_else(|| {
                "OpenCode CLI not found. Install OpenCode v2 with `curl -fsSL https://opencode.ai/v2/install | bash` (or `npm i -g @opencode/cli@latest`), run `opencode auth login`, then retry."
                    .into()
            })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn harness_resolve_configured(
    provider: String,
    binary_path: String,
) -> AppResult<ConfiguredBinary> {
    // The configured-path check runs the CLI's `--version` probe (up to
    // EXEC_TIMEOUT) as well as PATH resolution; keep that off the async runtime.
    tauri::async_runtime::spawn_blocking(move || {
        resolve_harness_binary_override(&provider, &binary_path).map(|path| ConfiguredBinary {
            path: path.to_string_lossy().into_owned(),
            args: None,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

pub(crate) fn initialize_runtime_binary_paths(
    runtime: &Mutex<Option<HashMap<String, String>>>,
    paths: HashMap<String, String>,
) -> HashMap<String, String> {
    let mut runtime = runtime
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    (*runtime.get_or_insert(paths)).clone()
}

#[tauri::command]
pub(crate) fn harness_runtime_binary_paths(
    host: State<'_, HarnessHost>,
    paths: HashMap<String, String>,
) -> HashMap<String, String> {
    initialize_runtime_binary_paths(&host.runtime_binary_paths, paths)
}

/// Must be a path a resolver would hand back, not an arbitrary binary
/// that merely shares a file name.
pub(crate) fn is_resolved_harness_binary(
    command: &str,
    binary_provider: Option<&str>,
    binary_path: Option<&str>,
) -> bool {
    let Some(provider) = binary_provider else {
        return false;
    };
    let resolved = match binary_path {
        Some(binary_path) => resolve_harness_binary_override(provider, binary_path),
        None => resolve_harness_binary_default(provider)
            .ok_or_else(|| format!("Unsupported configured harness provider: {provider}"))
            .map_err(AppError::from),
    };
    resolved.is_ok_and(|path| path == Path::new(command))
}

pub(crate) fn resolve_harness_binary_default(provider: &str) -> Option<PathBuf> {
    match provider {
        "opencode" => resolve_opencode(),
        _ => None,
    }
}

pub(crate) const MAX_CONFIGURED_BINARY_VALIDATIONS: usize = 32;
type ConfiguredBinaryValidation = (String, PathBuf);
type ConfiguredBinaryValidationCache = HashMap<(String, String), ConfiguredBinaryValidation>;

pub(crate) static CONFIGURED_BINARY_VALIDATIONS: OnceLock<Mutex<ConfiguredBinaryValidationCache>> =
    OnceLock::new();

pub(crate) fn configured_binary_fingerprint(path: &Path) -> Option<String> {
    let metadata = std::fs::metadata(path).ok()?;
    {
        use std::os::unix::fs::MetadataExt;
        Some(format!(
            "{}:{}:{}:{:?}",
            metadata.len(),
            metadata.dev(),
            metadata.ino(),
            metadata.modified().ok()
        ))
    }
}

pub(crate) fn resolve_harness_binary_override(
    provider: &str,
    binary_path: &str,
) -> AppResult<PathBuf> {
    let names: &[&str] = match provider {
        "opencode" => OPENCODE_BINARY_NAMES,
        _ => return Err(format!("Unsupported configured harness provider: {provider}").into()),
    };
    let path = resolve_configured_harness_binary(binary_path, provider, names)?;
    let fingerprint = configured_binary_fingerprint(&path);
    let key = (provider.to_string(), binary_path.to_string());
    let cache = CONFIGURED_BINARY_VALIDATIONS.get_or_init(|| Mutex::new(HashMap::new()));
    if let Some(fingerprint) = fingerprint.as_deref() {
        if let Ok(cache) = cache.lock() {
            if cache
                .get(&key)
                .is_some_and(|(cached, _)| cached.as_str() == fingerprint)
            {
                return Ok(path);
            }
        }
    }
    validate_harness_binary_version(provider, &path)?;
    if let Some(fingerprint) = fingerprint {
        if let Ok(mut cache) = cache.lock() {
            if cache.len() >= MAX_CONFIGURED_BINARY_VALIDATIONS {
                if let Some(oldest) = cache.keys().next().cloned() {
                    cache.remove(&oldest);
                }
            }
            cache.insert(key, (fingerprint, path.clone()));
        }
    }
    Ok(path)
}

/// Every OpenCode CLI this app talks to is a v2 release. A v1 binary
/// configured by hand still satisfies the format check, so the major version
/// is part of the gate for the opencode provider.
pub(crate) fn is_v2_harness_version(version: &str) -> bool {
    version.split_whitespace().any(|raw| {
        let token = raw
            .strip_prefix('v')
            .or_else(|| raw.strip_prefix('V'))
            .unwrap_or(raw);
        let token = token.split('+').next().unwrap_or(token);
        let core = token.split('-').next().unwrap_or(token);
        let mut parts = core.split('.');
        match (parts.next(), parts.next(), parts.next()) {
            (Some(major), Some(minor), Some(patch)) => {
                parts.next().is_none()
                    && major == "2"
                    && !minor.is_empty()
                    && minor.chars().all(|c| c.is_ascii_digit())
                    && !patch.is_empty()
                    && patch.chars().all(|c| c.is_ascii_digit())
            }
            _ => false,
        }
    })
}

pub(crate) fn validate_harness_binary_version(provider: &str, path: &Path) -> AppResult<()> {
    let version = exec_capture(&path.to_string_lossy(), &["--version".to_string()], None)?;
    match provider {
        "opencode"
            if is_v2_harness_version(&version)
                && version.to_ascii_lowercase().contains("opencode") =>
        {
            Ok(())
        }
        "opencode" => {
            Err(format!("Configured opencode binary is not a v2 release: {version}").into())
        }
        _ => Err(format!("Unsupported configured harness provider: {provider}").into()),
    }
}

pub(crate) fn resolve_configured_harness_binary(
    binary_path: &str,
    provider: &str,
    names: &[&str],
) -> AppResult<PathBuf> {
    let binary_path = binary_path.trim();
    if binary_path.is_empty() {
        return Err(format!("Configured {provider} binary path is empty.").into());
    }
    if binary_path.contains('\0') {
        return Err(format!("Invalid configured {provider} binary path.").into());
    }
    if !Path::new(binary_path).is_absolute() {
        return Err(format!("Configured {provider} binary path must be absolute.").into());
    }
    let path = existing_binary(expand_home(binary_path))
        .ok_or_else(|| format!("Configured {provider} binary is not executable: {binary_path}"))?;
    if !names.iter().any(|name| binary_name_eq(&path, name)) {
        return Err(format!("Configured path is not a {provider} binary: {binary_path}").into());
    }
    Ok(path)
}

/// Names an OpenCode install can have on disk. OpenCode v2 ships the
/// `opencode` binary; the old beta `opencode2` name is gone.
pub(crate) const OPENCODE_BINARY_NAMES: &[&str] = &["opencode"];

pub(crate) fn resolve_opencode() -> Option<PathBuf> {
    pick_opencode_binary(opencode_candidates())
}

/// Every place an OpenCode binary may live, in preference order.
pub(crate) fn opencode_candidates() -> Vec<PathBuf> {
    let home = dirs_home().map(PathBuf::from);
    let mut candidates: Vec<PathBuf> = Vec::new();

    for name in OPENCODE_BINARY_NAMES {
        if let Some(home) = &home {
            candidates.push(home.join(format!(".opencode/bin/{name}")));
            candidates.push(home.join(format!(".local/bin/{name}")));
            candidates.push(home.join(format!(".npm-global/bin/{name}")));
            candidates.push(home.join(format!(".cargo/bin/{name}")));
            candidates.push(home.join(format!("n/bin/{name}")));
        }
        candidates.push(PathBuf::from(format!("/opt/homebrew/bin/{name}")));
        candidates.push(PathBuf::from(format!("/usr/local/bin/{name}")));
        candidates.push(PathBuf::from(format!("/usr/bin/{name}")));
        candidates.push(PathBuf::from(format!("/snap/bin/{name}")));
        if let Some(from_shell) = which_via_login_shell(name) {
            candidates.push(from_shell);
        }
    }

    candidates
}

/// Pick the binary to run from the candidates that exist.
///
/// Deduplicates by canonical path first, which collapses symlinked or
/// hardlinked paths onto one install, then keeps the first candidate. Version
/// support is checked later by the version floor, which reports a precise
/// error instead of silently picking another install.
pub(crate) fn pick_opencode_binary(candidates: Vec<PathBuf>) -> Option<PathBuf> {
    distinct_opencode_binaries(candidates).into_iter().next()
}

/// The existing executables among `candidates`, one per canonical path, in
/// the order they were offered.
pub(crate) fn distinct_opencode_binaries(candidates: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut seen: HashSet<PathBuf> = HashSet::new();
    let mut distinct: Vec<PathBuf> = Vec::new();
    for candidate in candidates {
        let Some(path) = existing_binary(candidate) else {
            continue;
        };
        let key = std::fs::canonicalize(&path).unwrap_or_else(|_| path.clone());
        if seen.insert(key) {
            distinct.push(path);
        }
    }
    distinct
}

/// Look `name` up in the interactive login shell's PATH.
///
/// Reads the cached PATH rather than spawning a shell per lookup: six
/// resolvers each asking `command -v` meant six shell startups per probe.
pub(crate) fn which_via_login_shell(name: &str) -> Option<PathBuf> {
    which_in_path(&gui_search_path(), name)
}

pub(crate) fn which_in_path(path: &str, name: &str) -> Option<PathBuf> {
    std::env::split_paths(std::ffi::OsStr::new(path)).find_map(|dir| {
        if dir.as_os_str().is_empty() {
            return None;
        }
        existing_binary(dir.join(name))
    })
}

pub(crate) fn existing_binary(path: PathBuf) -> Option<PathBuf> {
    is_executable_file(&path).then_some(path)
}

pub(crate) fn binary_name_eq(path: &Path, expected: &str) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name == expected)
}

pub(crate) fn is_executable_file(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(path)
        .map(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
        .unwrap_or(false)
}

/// Resolve `name` the way a terminal would, then fall back to common install
/// dirs. Desktop-launched apps often inherit a minimal PATH (`/usr/bin:/bin/…`),
/// so version managers / `~/.local/bin` tools look missing unless we search here.
pub(crate) fn resolve_gui_binary(name: &str) -> Option<PathBuf> {
    which_in_path(&gui_search_path(), name)
}

/// Pin a resolved program to an absolute path without following symlinks.
///
/// `canonicalize` turns a dispatcher symlink such as `/snap/bin/gh` into
/// `/usr/bin/snap`; the child then receives `gh` arguments under the wrong
/// argv[0] and fails. `absolute` keeps the name the dispatcher expects while
/// still anchoring a relative PATH entry to this process's cwd, so a binary
/// planted in a project cannot run when the child changes directory.
pub(crate) fn pin_gui_binary(program: &Path) -> Option<PathBuf> {
    std::path::absolute(program).ok()
}

pub(crate) fn gui_search_path() -> String {
    gui_search_path_from(login_shell_path(), dirs_home(), std::env::var("PATH").ok())
}

/// `gui_search_path` without ever starting the login shell: its PATH is used
/// only when something already read it. Frequent git calls take this so
/// filters like git-lfs resolve from a desktop launch without a status refresh
/// waiting on a slow `.bashrc`.
pub(crate) fn cached_gui_search_path() -> String {
    gui_search_path_from(
        peek_login_shell_path(&LOGIN_SHELL_ENV),
        dirs_home(),
        std::env::var("PATH").ok(),
    )
}

pub(crate) fn gui_search_path_from(
    login_path: Option<String>,
    home: Option<String>,
    existing: Option<String>,
) -> String {
    let mut parts: Vec<PathBuf> = Vec::new();
    // Login-shell PATH first so version managers (volta, nix, deno, flatpak)
    // and custom dirs match the user's terminal. Our own PATH next: that read
    // can fail or time out, and an app started from a terminal still inherits
    // the real thing, which beats guessing. The fixed dirs come last — they
    // are all a desktop launch has, and preferring them over an inherited PATH
    // is how an abandoned `~/.local/bin` install wins.
    if let Some(path) = login_path {
        parts.extend(std::env::split_paths(&path));
    }
    if let Some(existing) = existing {
        parts.extend(std::env::split_paths(&existing));
    }
    if let Some(home) = home {
        parts.push(format!("{home}/.local/bin").into());
        parts.push(format!("{home}/.cargo/bin").into());
        parts.push(format!("{home}/.opencode/bin").into());
        parts.push(format!("{home}/.npm-global/bin").into());
        parts.push(format!("{home}/.bun/bin").into());
        parts.push(format!("{home}/.volta/bin").into());
        parts.push(format!("{home}/.local/share/pnpm").into());
        parts.push(format!("{home}/.deno/bin").into());
        parts.push(format!("{home}/.nix-profile/bin").into());
        parts.push(format!("{home}/.local/share/flatpak/exports/bin").into());
    }
    parts.push("/nix/var/nix/profiles/default/bin".into());
    parts.push("/run/current-system/sw/bin".into());
    parts.push("/home/linuxbrew/.linuxbrew/bin".into());
    parts.push("/var/lib/flatpak/exports/bin".into());
    parts.push("/usr/local/bin".into());
    parts.push("/usr/bin".into());
    parts.push("/bin".into());
    parts.push("/snap/bin".into());
    std::env::join_paths(parts)
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

pub(crate) fn apply_gui_path(cmd: &mut Command) {
    cmd.env("PATH", gui_search_path());
}

pub(crate) fn apply_gui_env(cmd: &mut Command) {
    apply_gui_path(cmd);
    if let Some(id) = passwd_identity() {
        if std::env::var_os("HOME").is_none() {
            cmd.env("HOME", &id.home);
        }
        if std::env::var_os("USER").is_none() {
            cmd.env("USER", &id.user);
            cmd.env("LOGNAME", &id.user);
        }
        if std::env::var_os("SHELL").is_none() && !id.shell.is_empty() {
            cmd.env("SHELL", &id.shell);
        }
    } else if let Some(home) = dirs_home() {
        cmd.env("HOME", &home);
    }
    if std::env::var_os("LANG").is_none() && std::env::var_os("LC_ALL").is_none() {
        // C.UTF-8 ships with glibc and never depends on a generated locale,
        // unlike en_US.UTF-8, which an Arch/Fedora base install may not have.
        cmd.env("LANG", "C.UTF-8");
    }
}

pub(crate) fn prepare_child(cmd: &mut Command) {
    apply_gui_env(cmd);
    isolate_child(cmd);
}

pub(crate) static LOGIN_SHELL_ENV: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);

/// Reads the login shell environment on a background thread, once.
///
/// The read runs the user's `.zshrc`/`.bashrc` under a login shell and can
/// take seconds; doing it lazily would put that wait on whichever command
/// needed PATH first (a git commit, a terminal spawn). Starting it at boot
/// keeps the cost off the interactive thread and usually finishes it before
/// the user can ask for anything.
pub(crate) fn warm_login_shell_path() {
    static WARMED: OnceLock<()> = OnceLock::new();
    WARMED.get_or_init(|| {
        thread::spawn(|| {
            let _ = login_shell_env("PATH");
        });
    });
}

/// Keys worth keeping out of `printenv`. PATH is the important one: a
/// desktop-launched app inherits only a minimal PATH.
pub(crate) const LOGIN_SHELL_KEYS: [&str; 1] = ["PATH"];

pub(crate) fn login_shell_path() -> Option<String> {
    login_shell_env("PATH")
}

/// `try_lock`, not `lock`: the read holds the lock while the shell runs, so
/// waiting for it would block just like resolving it.
pub(crate) fn peek_login_shell_path(
    cache: &Mutex<Option<HashMap<String, String>>>,
) -> Option<String> {
    let cache = cache.try_lock().ok()?;
    cache
        .as_ref()?
        .get("PATH")
        .cloned()
        .filter(|value| !value.is_empty())
}

pub(crate) fn login_shell_env(name: &str) -> Option<String> {
    let mut cache = LOGIN_SHELL_ENV.lock().ok()?;
    cache
        .get_or_insert_with(load_login_shell_env)
        .get(name)
        .cloned()
        .filter(|value| !value.is_empty())
}

pub(crate) fn load_login_shell_env() -> HashMap<String, String> {
    load_unix_login_shell_env()
}

/// Read the environment the user actually gets in a terminal.
///
/// `-lic`, not `-lc`: zsh reads `.zshrc` only for *interactive* shells, and
/// version managers (nvm, fnm, mise, volta) all initialize from there. A
/// login-but-not-interactive shell sees `.zshenv`/`.zprofile` only, so every
/// nvm-managed CLI looks uninstalled.
pub(crate) fn load_unix_login_shell_env() -> HashMap<String, String> {
    let shell = std::env::var("SHELL").unwrap_or("/bin/bash".into());
    let mut cmd = Command::new(&shell);
    cmd.args(["-lic", "printenv"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    isolate_child(&mut cmd);
    let Ok(child) = cmd.spawn() else {
        return HashMap::new();
    };
    let pid = child.id();
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let _ = tx.send(child.wait_with_output());
    });
    let output = match rx.recv_timeout(LOGIN_SHELL_TIMEOUT) {
        Ok(Ok(output)) => output,
        _ => {
            terminate(pid);
            return HashMap::new();
        }
    };
    let mut map = HashMap::new();
    for line in String::from_utf8_lossy(&output.stdout).lines() {
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        if LOGIN_SHELL_KEYS.contains(&key) && !value.is_empty() {
            map.insert(key.to_string(), value.to_string());
        }
    }
    map
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::symlink;

    #[test]
    fn pin_gui_binary_keeps_a_dispatcher_symlink() {
        let dir = std::env::temp_dir().join(format!("kernelcode-pin-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let target = dir.join("snap");
        std::fs::write(&target, b"").unwrap();
        let link = dir.join("gh");
        symlink(&target, &link).unwrap();

        let pinned = pin_gui_binary(&link).unwrap();
        assert!(pinned.is_absolute());
        assert_eq!(pinned, link);
        assert_eq!(std::fs::read_link(&pinned).unwrap(), target);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pin_gui_binary_anchors_a_relative_path() {
        let pinned = pin_gui_binary(Path::new("./gh")).unwrap();
        assert!(pinned.is_absolute());
        assert!(pinned.ends_with("gh"));
    }
}
