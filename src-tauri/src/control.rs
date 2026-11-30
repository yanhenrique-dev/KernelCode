//! Authenticated loopback transport. App windows own execution; callers never
//! receive arbitrary Tauri command access or direct database write access.
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

const APP_TURN_INACTIVE: &str = "KernelCode app access is inactive. Use /operator once in this thread to enable it, then call the CLI during an active agent turn. Retrying this request now will not enable access.";

/// The only actions a notes-only token may ever perform. Also enforced here,
/// server side, so a modified CLI cannot escalate the grant.
pub(crate) const NOTES_ACTIONS: [&str; 2] = ["notes.list", "notes.read"];

#[derive(Clone)]
struct Grant {
    window: String,
    session: String,
    cwd: String,
    token: String,
}
struct Pending {
    window: String,
    reply: mpsc::Sender<Value>,
}
struct ActiveTurn {
    window: String,
    cwd: String,
    app_allowed: bool,
}
#[derive(Default)]
struct Inner {
    grants: HashMap<String, Grant>,
    app_grants: HashMap<String, Grant>,
    notes_grants: HashMap<String, Grant>,
    pending: HashMap<String, Pending>,
    workers: HashMap<String, String>,
    scratch: HashMap<String, PathBuf>,
    active: HashMap<String, ActiveTurn>,
}
impl Inner {
    // Provider processes can stay alive between turns, so install the token
    // before their first spawn. request_grant still requires an opted-in turn.
    fn prepare_app_grant(&mut self, session: &str, window: &str, cwd: &str) -> bool {
        if self.workers.contains_key(session) || self.grants.contains_key(session) {
            return false;
        }
        let token = self
            .app_grants
            .get(session)
            .map(|grant| grant.token.clone())
            .unwrap_or_else(|| {
                format!(
                    "{}{}",
                    uuid::Uuid::new_v4().simple(),
                    uuid::Uuid::new_v4().simple()
                )
            });
        self.app_grants.insert(
            session.to_string(),
            Grant {
                window: window.to_string(),
                session: session.to_string(),
                cwd: cwd.to_string(),
                token,
            },
        );
        true
    }

    /// One token per session, rotated only when the user turns access on
    /// again. The setting owns the lifetime of this grant.
    fn prepare_notes_grant(&mut self, session: &str, window: &str, cwd: &str) -> String {
        if let Some(grant) = self
            .notes_grants
            .get(session)
            .filter(|grant| grant.window == window && grant.cwd == cwd)
        {
            return grant.token.clone();
        }
        let token = format!(
            "{}{}",
            uuid::Uuid::new_v4().simple(),
            uuid::Uuid::new_v4().simple()
        );
        self.notes_grants.insert(
            session.to_string(),
            Grant {
                window: window.to_string(),
                session: session.to_string(),
                cwd: cwd.to_string(),
                token: token.clone(),
            },
        );
        token
    }

    fn window_sessions(&self, label: &str) -> Vec<String> {
        let leads: Vec<String> = self
            .grants
            .values()
            .filter(|grant| grant.window == label)
            .map(|grant| grant.session.clone())
            .collect();
        let mut ids = leads.clone();
        ids.extend(
            self.app_grants
                .values()
                .filter(|grant| grant.window == label)
                .map(|grant| grant.session.clone()),
        );
        ids.extend(
            self.notes_grants
                .values()
                .filter(|grant| grant.window == label)
                .map(|grant| grant.session.clone()),
        );
        ids.extend(
            self.workers
                .iter()
                .filter(|(_, lead)| leads.contains(lead))
                .map(|(id, _)| id.clone()),
        );
        ids.extend(
            self.active
                .iter()
                .filter(|(_, turn)| turn.window == label)
                .map(|(id, _)| id.clone()),
        );
        ids.sort();
        ids.dedup();
        ids
    }
    fn close_window(&mut self, label: &str) -> Vec<String> {
        let ids = self.window_sessions(label);
        let removed_cwds: Vec<String> = self
            .grants
            .values()
            .filter(|grant| ids.contains(&grant.session))
            .map(|grant| grant.cwd.clone())
            .collect();
        self.grants.retain(|id, _| !ids.contains(id));
        self.app_grants.retain(|id, _| !ids.contains(id));
        self.notes_grants.retain(|id, _| !ids.contains(id));
        self.workers.retain(|id, _| !ids.contains(id));
        let scratch: Vec<PathBuf> = self
            .scratch
            .iter()
            .filter(|(id, _)| ids.contains(*id))
            .map(|(_, path)| path.clone())
            .collect();
        self.scratch.retain(|id, _| !ids.contains(id));
        for path in scratch {
            remove_worker_scratch(&path);
        }
        self.active.retain(|id, _| !ids.contains(id));
        self.pending.retain(|_, pending| {
            if pending.window != label {
                return true;
            }
            let _ = pending
                .reply
                .send(json!({"ok":false,"error":"KernelCode window closed"}));
            false
        });
        for cwd in &removed_cwds {
            remove_control_credential(cwd);
        }
        ids
    }
}
pub struct ControlHost {
    endpoint: String,
    inner: Arc<Mutex<Inner>>,
}

fn paths_overlap(a: &str, b: &str) -> bool {
    a == b || a.starts_with(&format!("{b}/")) || b.starts_with(&format!("{a}/"))
}

pub(crate) fn comparison_path(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

// A lead agent may exist outside any process KernelCode spawns (for example an
// opencode server started by systemd). Env credentials are injected only at
// spawn time (configure_child), so those leads would never reach the control
// CLI. Instead the app drops a per-checkout credential file keyed by the
// comparison cwd, owner-only, that the CLI reads as a fallback. Files are
// rewritten on each control_enable (token rotates) and removed on disable or
// when the window closes, so a stale file never outlives its grant.
//
// The directory lives under XDG_RUNTIME_DIR when that is a private directory
// owned by this user, with /run/user/<uid> and the temp dir as fallbacks. A
// fixed /tmp path let another user pre-create the directory and receive the
// token; every fallback now rejects symlinks and foreign owners.
#[cfg(unix)]
fn private_runtime_dir(path: &Path) -> bool {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};
    let Ok(metadata) = std::fs::symlink_metadata(path) else {
        return false;
    };
    path.is_absolute()
        && metadata.is_dir()
        && !metadata.file_type().is_symlink()
        // SAFETY: `geteuid` takes no arguments and returns a scalar; no memory is dereferenced.
        && metadata.uid() == unsafe { libc::geteuid() }
        && metadata.permissions().mode() & 0o077 == 0
}

fn control_credential_base() -> PathBuf {
    #[cfg(unix)]
    {
        if let Some(dir) = std::env::var_os("XDG_RUNTIME_DIR")
            .map(PathBuf::from)
            .filter(|dir| private_runtime_dir(dir))
        {
            return dir;
        }
        // SAFETY: `geteuid` takes no arguments and returns a scalar; no memory is dereferenced.
        let run_user = PathBuf::from(format!("/run/user/{}", unsafe { libc::geteuid() }));
        if private_runtime_dir(&run_user) {
            return run_user;
        }
    }
    std::env::temp_dir()
}

fn control_credential_dir_in(base: &Path) -> AppResult<PathBuf> {
    let dir = base.join("kernelcode-control");
    crate::app_paths::ensure_private_dir(&dir, false)?;
    Ok(dir)
}

fn control_credential_dir() -> AppResult<PathBuf> {
    control_credential_dir_in(&control_credential_base())
}

fn control_credential_file_name(cwd: &str) -> String {
    use sha2::{Digest, Sha256};
    let key: String = Sha256::digest(cwd.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    format!("{key}.json")
}

fn control_credential_path(cwd: &str) -> Option<PathBuf> {
    Some(
        control_credential_dir()
            .ok()?
            .join(control_credential_file_name(cwd)),
    )
}

fn write_control_credential(cwd: &str, endpoint: &str, token: &str) -> AppResult<()> {
    let dir = control_credential_dir()?;
    let path = dir.join(control_credential_file_name(cwd));
    let payload = json!({
        "cwd": cwd,
        "endpoint": endpoint,
        "token": token,
    });
    // Write a sibling and rename it over the target: a reader never sees a
    // half-written token, and rename replaces a planted symlink instead of
    // following it. create_new refuses to reuse an existing temp entry.
    let tmp = dir.join(format!(".{}.tmp", uuid::Uuid::new_v4().simple()));
    let result = (|| -> AppResult<()> {
        use std::io::Write;
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&tmp).map_err(|e| e.to_string())?;
        file.write_all(payload.to_string().as_bytes())
            .map_err(|e| e.to_string())?;
        drop(file);
        std::fs::rename(&tmp, &path).map_err(|e| AppError::from(e.to_string()))
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

fn read_private_file(path: &Path) -> Option<String> {
    use std::io::Read;
    use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
    let mut file = std::fs::OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(path)
        .ok()?;
    let metadata = file.metadata().ok()?;
    // SAFETY: `geteuid` takes no arguments and returns a scalar; no memory is dereferenced.
    if !metadata.is_file() || metadata.uid() != unsafe { libc::geteuid() } {
        return None;
    }
    let mut text = String::new();
    file.read_to_string(&mut text).ok()?;
    Some(text)
}

/// Reads the fallback credential for a checkout. Returns `(endpoint, token)`
/// only when the stored cwd matches, so a renamed checkout cannot reuse a
/// grant written for the old path.
pub(crate) fn read_control_credential(cwd: &str) -> Option<(String, String)> {
    let text = read_private_file(&control_credential_path(cwd)?)?;
    let value: Value = serde_json::from_str(&text).ok()?;
    let endpoint = value.get("endpoint")?.as_str()?.to_string();
    let token = value.get("token")?.as_str()?.to_string();
    let stored = value.get("cwd")?.as_str()?.to_string();
    (stored == cwd).then_some((endpoint, token))
}

fn remove_control_credential(cwd: &str) {
    if let Some(path) = control_credential_path(cwd) {
        let _ = std::fs::remove_file(path);
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Request {
    token: String,
    namespace: String,
    action: String,
    input: Value,
    request_id: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Event {
    id: String,
    namespace: String,
    session_id: String,
    request_id: String,
    action: String,
    input: Value,
}

/// Token comparisons must not short-circuit on the first differing byte: a
/// local attacker who can open the loopback socket could otherwise recover a
/// grant token one byte at a time by measuring the response. Grant tokens are
/// fixed-length (two UUIDs), so the length check leaks nothing useful.
fn token_eq(stored: &str, presented: &str) -> bool {
    let stored = stored.as_bytes();
    let presented = presented.as_bytes();
    if stored.len() != presented.len() {
        return false;
    }
    let mut diff = 0_u8;
    for (left, right) in stored.iter().zip(presented) {
        diff |= *left ^ *right;
    }
    diff == 0
}

fn request_grant(host: &Inner, namespace: &str, token: &str) -> AppResult<Grant> {
    let grant = match namespace {
        "control" => host
            .grants
            .values()
            .find(|grant| token_eq(&grant.token, token)),
        "app" => host
            .app_grants
            .values()
            .find(|grant| token_eq(&grant.token, token)),
        "notes" => host
            .notes_grants
            .values()
            .find(|grant| token_eq(&grant.token, token)),
        _ => return Err("Unknown control namespace".into()),
    }
    .cloned()
    .ok_or("Connection revoked or unauthorized")?;
    if namespace == "app"
        && (host.grants.contains_key(&grant.session)
            || host.workers.contains_key(&grant.session)
            || !host
                .active
                .get(&grant.session)
                .is_some_and(|turn| turn.window == grant.window && turn.app_allowed))
    {
        return Err(APP_TURN_INACTIVE.into());
    }
    Ok(grant)
}

fn action_allowed(namespace: &str, action: &str) -> bool {
    namespace != "notes" || NOTES_ACTIONS.contains(&action)
}

pub fn init(app: &AppHandle) -> AppResult<()> {
    sweep_worker_scratch();
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let endpoint = listener
        .local_addr()
        .map_err(|e| e.to_string())?
        .to_string();
    let inner = Arc::new(Mutex::new(Inner::default()));
    app.manage(ControlHost {
        endpoint,
        inner: inner.clone(),
    });
    let app = app.clone();
    std::thread::spawn(move || {
        // Limit concurrent readers, including unauthenticated sockets.
        let (tx, rx) = mpsc::sync_channel::<TcpStream>(32);
        let rx = Arc::new(Mutex::new(rx));
        for _ in 0..8 {
            let rx = rx.clone();
            let app = app.clone();
            let inner = inner.clone();
            std::thread::spawn(move || loop {
                let stream = match rx.lock() {
                    Ok(rx) => rx.recv(),
                    Err(_) => return,
                };
                let Ok(stream) = stream else { return };
                serve(stream, &app, &inner);
            });
        }
        for stream in listener.incoming().flatten() {
            let _ = tx.try_send(stream);
        }
    });
    Ok(())
}

fn serve(mut stream: TcpStream, app: &AppHandle, inner: &Arc<Mutex<Inner>>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(3)));
    let result = (|| -> AppResult<Value> {
        let mut raw = String::new();
        BufReader::new(&mut stream)
            .take(262_145)
            .read_line(&mut raw)
            .map_err(|e| e.to_string())?;
        if raw.len() > 262_144 {
            return Err("Request exceeds 256 KiB".into());
        }
        let request: Request = serde_json::from_str(&raw).map_err(|_| "Invalid control request")?;
        if !action_allowed(&request.namespace, &request.action) {
            return Err("This token only allows notes.list and notes.read".into());
        }
        if !request.input.is_object()
            || request.request_id.is_empty()
            || request.request_id.len() > 128
        {
            return Err("Invalid input or request ID".into());
        }
        let id = uuid::Uuid::new_v4().to_string();
        let (tx, rx) = mpsc::channel();
        let grant = {
            let mut host = inner.lock().map_err(|_| "Control service unavailable")?;
            let grant = request_grant(&host, &request.namespace, &request.token)?;
            if host.pending.len() >= 24 {
                return Err("Too many pending control requests".into());
            }
            host.pending.insert(
                id.clone(),
                Pending {
                    window: grant.window.clone(),
                    reply: tx,
                },
            );
            grant
        };
        let event = Event {
            id: id.clone(),
            namespace: request.namespace,
            session_id: grant.session,
            request_id: request.request_id,
            action: request.action,
            input: request.input,
        };
        let delivered = app.emit_to(grant.window.as_str(), crate::events::CONTROL_REQUEST, event);
        let result = if delivered.is_err() {
            Err("KernelCode executor is unavailable".into())
        } else {
            rx.recv_timeout(Duration::from_secs(35))
                .map_err(|_| "Control request timed out. Retry with the same request ID.".into())
        };
        if let Ok(mut host) = inner.lock() {
            host.pending.remove(&id);
        }
        result
    })();
    let response = result.unwrap_or_else(|error| {
        if error.to_string() == APP_TURN_INACTIVE {
            json!({"ok": false, "error": error, "retryable": false})
        } else {
            json!({"ok": false, "error": error})
        }
    });
    let _ = writeln!(stream, "{response}");
}

/// Credentials for the notes-only CLI. The frontend injects these into an
/// agent only while its "allow agents to read notes" setting is on.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NotesAccess {
    pub endpoint: String,
    pub token: String,
    pub executable: String,
}

#[tauri::command(async)]
pub fn notes_access_enable(
    window: WebviewWindow,
    host: State<'_, ControlHost>,
    session_id: String,
    cwd: String,
) -> AppResult<NotesAccess> {
    crate::session_store::validate_id(&session_id, "session")?;
    let cwd = std::fs::canonicalize(crate::fs::expand_home(&cwd)).map_err(|e| e.to_string())?;
    if !cwd.is_dir() {
        return Err("Choose a project folder first".into());
    }
    let cwd = comparison_path(&cwd);
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Control service unavailable")?;
    let token = inner.prepare_notes_grant(&session_id, window.label(), &cwd);
    let executable = std::env::current_exe().map_err(|e| e.to_string())?;
    Ok(NotesAccess {
        endpoint: host.endpoint.clone(),
        token,
        executable: executable.to_string_lossy().into_owned(),
    })
}

#[tauri::command(async)]
pub fn notes_access_disable(
    window: WebviewWindow,
    host: State<'_, ControlHost>,
    session_id: String,
) -> AppResult<()> {
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Control service unavailable")?;
    if inner
        .notes_grants
        .get(&session_id)
        .is_some_and(|grant| grant.window == window.label())
    {
        inner.notes_grants.remove(&session_id);
    }
    Ok(())
}

#[tauri::command(async)]
pub fn control_enable(
    window: WebviewWindow,
    host: State<'_, ControlHost>,
    session_id: String,
    cwd: String,
) -> AppResult<String> {
    let cwd = std::fs::canonicalize(crate::fs::expand_home(&cwd)).map_err(|e| e.to_string())?;
    if !cwd.is_dir() {
        return Err("Choose a project folder first".into());
    }
    let cwd = comparison_path(&cwd);
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Control service unavailable")?;
    if let Some((id, _)) = inner
        .active
        .iter()
        .find(|(id, turn)| *id != &session_id && paths_overlap(&turn.cwd, &cwd))
    {
        return Err(format!(
            "Another session ({id}) is running in this checkout. Stop it before enabling orchestration."
        )
        .into());
    }
    if inner.grants.values().any(|g| {
        paths_overlap(&g.cwd, &cwd) && (g.session != session_id || g.window != window.label())
    }) {
        return Err("This checkout already has an orchestrator in another session".into());
    }
    // A lead may return to ordinary chat without respawning its provider.
    // Keep its app token installed but unusable until a later opted-in turn.
    inner.prepare_app_grant(&session_id, window.label(), &cwd);
    let grant = Grant {
        window: window.label().into(),
        session: session_id.clone(),
        cwd,
        token: format!(
            "{}{}",
            uuid::Uuid::new_v4().simple(),
            uuid::Uuid::new_v4().simple()
        ),
    };
    inner.grants.insert(session_id.clone(), grant.clone());
    // Also publishes the credential for a lead spawned outside KernelCode; a
    // failure is not fatal because spawned leads still get the env vars.
    let _ = write_control_credential(&grant.cwd, &host.endpoint, &grant.token);
    let executable = std::env::current_exe().map_err(|e| e.to_string())?;
    Ok(executable.to_string_lossy().into_owned())
}

#[tauri::command(async)]
pub fn control_disable(
    window: WebviewWindow,
    host: State<'_, ControlHost>,
    session_id: String,
) -> AppResult<()> {
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Control service unavailable")?;
    if let Some(grant) = inner
        .grants
        .get(&session_id)
        .filter(|g| g.window == window.label())
        .cloned()
    {
        inner.grants.remove(&session_id);
        inner.workers.retain(|_, parent| parent != &session_id);
        let workers = inner.workers.clone();
        let scratch: Vec<PathBuf> = inner
            .scratch
            .iter()
            .filter(|(id, _)| !workers.contains_key(*id))
            .map(|(_, path)| path.clone())
            .collect();
        inner.scratch.retain(|id, _| workers.contains_key(id));
        for path in scratch {
            remove_worker_scratch(&path);
        }
        remove_control_credential(&grant.cwd);
    }
    Ok(())
}

#[tauri::command(async)]
pub fn control_attach_worker(
    window: WebviewWindow,
    host: State<'_, ControlHost>,
    lead_id: String,
    session_id: String,
) -> AppResult<String> {
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Control service unavailable")?;
    if inner
        .grants
        .get(&lead_id)
        .is_none_or(|grant| grant.window != window.label())
    {
        return Err("Lead connection is inactive".into());
    }
    let scratch = match inner.scratch.get(&session_id) {
        Some(path) if path.is_dir() => path.clone(),
        _ => create_worker_scratch()?,
    };
    inner.workers.insert(session_id.clone(), lead_id);
    inner.app_grants.remove(&session_id);
    inner.scratch.insert(session_id, scratch.clone());
    Ok(scratch.to_string_lossy().into_owned())
}

fn create_worker_scratch() -> AppResult<PathBuf> {
    let path = std::env::temp_dir().join(format!("kernelcode-worker-{}", uuid::Uuid::new_v4()));
    let builder = std::fs::DirBuilder::new();
    #[cfg(unix)]
    let builder = {
        use std::os::unix::fs::DirBuilderExt;
        let mut builder = builder;
        builder.mode(0o700);
        builder
    };
    builder.create(&path).map_err(|e| e.to_string())?;
    std::fs::canonicalize(path)
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

fn remove_worker_scratch(path: &Path) {
    let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
        return;
    };
    if !name.starts_with("kernelcode-worker-") {
        return;
    }
    let _ = std::fs::remove_dir_all(path);
}

/// Remove scratch directories left by a previous process. The app is
/// single-instance, so no live worker owns these at startup.
fn sweep_worker_scratch() {
    let Ok(entries) = std::fs::read_dir(std::env::temp_dir()) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        if name.starts_with("kernelcode-worker-") && path.is_dir() {
            let _ = std::fs::remove_dir_all(&path);
        }
    }
}

fn configure_worker_scratch(cmd: &mut Command, path: &Path) {
    // Native temp-file helpers and shell mktemp use the same private scope
    // that is named in the worker's assignment prompt.
    cmd.env("TMPDIR", path).env("TMP", path).env("TEMP", path);
}

#[tauri::command(async)]
pub fn control_authorize_turn(
    window: WebviewWindow,
    host: State<'_, ControlHost>,
    session_id: String,
    cwd: String,
    app_access: bool,
) -> AppResult<()> {
    let workdir = crate::fs::expand_home(&cwd);
    let cwd = std::fs::canonicalize(&workdir)
        .map_err(|e| format!("Working directory {}: {e}", workdir.display()))?;
    let cwd = comparison_path(&cwd);
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Control service unavailable")?;
    if let Some(lead) = inner
        .grants
        .values()
        .find(|grant| paths_overlap(&grant.cwd, &cwd))
    {
        if lead.window != window.label()
            || (lead.session != session_id && inner.workers.get(&session_id) != Some(&lead.session))
        {
            return Err("This checkout is controlled by an orchestrator. Stop that run before starting independent work.".into());
        }
    }
    let eligible = inner.prepare_app_grant(&session_id, window.label(), &cwd);
    let app_allowed = app_access && eligible;
    inner.active.insert(
        session_id,
        ActiveTurn {
            window: window.label().to_string(),
            cwd,
            app_allowed,
        },
    );
    Ok(())
}

#[tauri::command]
pub fn control_turn_finished(host: State<'_, ControlHost>, session_id: String) {
    if let Ok(mut inner) = host.inner.lock() {
        inner.active.remove(&session_id);
    }
}

pub fn window_closed(app: &AppHandle, label: &str) {
    let host = app.state::<ControlHost>();
    let ids = {
        let Ok(inner) = host.inner.lock() else { return };
        inner.window_sessions(label)
    };
    for id in &ids {
        let _ = crate::harness::harness_kill(app.state(), id.clone());
    }
    if let Ok(mut inner) = host.inner.lock() {
        inner.close_window(label);
    };
}

pub fn configure_child(app: &AppHandle, session_id: &str, cmd: &mut Command) {
    cmd.env_remove("KERNELCODE_CONTROL_ENDPOINT")
        .env_remove("KERNELCODE_CONTROL_TOKEN")
        .env_remove("KERNELCODE_APP_ENDPOINT")
        .env_remove("KERNELCODE_APP_TOKEN");
    let Some(host) = app.try_state::<ControlHost>() else {
        return;
    };
    let Ok(inner) = host.inner.lock() else {
        return;
    };
    if let Some(grant) = inner.grants.get(session_id) {
        cmd.env("KERNELCODE_CONTROL_ENDPOINT", &host.endpoint)
            .env("KERNELCODE_CONTROL_TOKEN", &grant.token);
    }
    if let Some(grant) = inner.app_grants.get(session_id) {
        cmd.env("KERNELCODE_APP_ENDPOINT", &host.endpoint)
            .env("KERNELCODE_APP_TOKEN", &grant.token);
    }
    if let Some(scratch) = inner.scratch.get(session_id) {
        configure_worker_scratch(cmd, scratch);
    }
}

#[tauri::command]
pub fn app_cli_path() -> AppResult<String> {
    std::env::current_exe()
        .map(|path| path.to_string_lossy().into_owned())
        .map_err(|error| error.to_string())
        .map_err(AppError::from)
}

#[tauri::command]
pub fn control_reply(
    window: WebviewWindow,
    host: State<'_, ControlHost>,
    id: String,
    response: Value,
) -> AppResult<()> {
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Control service unavailable")?;
    if inner
        .pending
        .get(&id)
        .is_some_and(|p| p.window == window.label())
    {
        if let Some(pending) = inner.pending.remove(&id) {
            let _ = pending.reply.send(response);
        }
    }
    Ok(())
}

#[tauri::command(async)]
pub fn control_save(
    store: State<'_, crate::session_store::SessionStore>,
    lead_id: String,
    state: String,
) -> AppResult<()> {
    if state.len() > 8_000_000 {
        return Err("Orchestration history is too large".into());
    }
    let run: Value = serde_json::from_str(&state).map_err(|_| "Invalid run state")?;
    let conn = store.lock_conn()?;
    crate::session_store::save_orchestration(&conn, &lead_id, &run).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command(async)]
pub fn control_load(
    store: State<'_, crate::session_store::SessionStore>,
    lead_id: String,
) -> AppResult<Option<String>> {
    use rusqlite::OptionalExtension;
    store
        .lock_conn()?
        .query_row(
            "SELECT state FROM orchestration_runs WHERE lead_id=?1",
            [lead_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

fn resolve_scope(root: &Path, value: &str) -> AppResult<String> {
    let path = Path::new(value);
    if value.is_empty()
        || path.is_absolute()
        || path
            .components()
            .any(|c| matches!(c, Component::ParentDir | Component::Prefix(_)))
    {
        return Err("Write scopes must be project-relative paths without '..'".into());
    }
    let root = std::fs::canonicalize(root).map_err(|e| e.to_string())?;
    let mut existing = root.join(path);
    let mut missing = Vec::new();
    while !existing.exists() {
        missing.push(existing.file_name().ok_or("Invalid scope")?.to_os_string());
        if !existing.pop() {
            return Err("Invalid scope".into());
        }
    }
    existing = std::fs::canonicalize(existing).map_err(|e| e.to_string())?;
    if !existing.starts_with(&root) {
        return Err("Write scope points outside the project".into());
    }
    for part in missing.into_iter().rev() {
        existing.push(part);
    }
    Ok(comparison_path(&existing))
}

/// Resolve reported writes as well as scopes: aliases and symlinks must not
/// turn a private scratch directory into an exemption for another worker's files.
#[tauri::command(async)]
pub fn control_write_path(path: String) -> AppResult<String> {
    let path = Path::new(&path);
    if !path.is_absolute() {
        return Err("Reported write paths must be absolute".into());
    }
    let mut existing = path;
    let mut missing = Vec::new();
    while !existing.exists() {
        // A dangling symlink cannot be treated as a new ordinary file.
        if std::fs::symlink_metadata(existing).is_ok() {
            return Err("Reported write path contains a dangling symlink".into());
        }
        missing.push(
            existing
                .file_name()
                .ok_or("Invalid write path")?
                .to_os_string(),
        );
        existing = existing.parent().ok_or("Invalid write path")?;
    }
    let mut resolved = std::fs::canonicalize(existing).map_err(|e| e.to_string())?;
    for part in missing.into_iter().rev() {
        resolved.push(part);
    }
    Ok(resolved.to_string_lossy().into_owned())
}

#[tauri::command(async)]
pub fn control_scopes(cwd: String, files: Vec<String>) -> AppResult<Vec<String>> {
    if files.len() > 64 {
        return Err("At most 64 write scopes per task".into());
    }
    files
        .iter()
        .map(|file| {
            resolve_scope(&crate::fs::expand_home(&cwd), file)
                .map_err(|error| AppError::from(format!("Invalid write scope \"{file}\": {error}")))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_comparison_accepts_only_the_exact_token() {
        let token = "a1b2c3d4";
        assert!(token_eq(token, token));
        assert!(!token_eq(token, "a1b2c3d5"));
        assert!(!token_eq(token, "a1b2c3"));
        assert!(!token_eq(token, ""));
    }

    #[test]
    fn app_tokens_are_bound_to_active_turns_and_cannot_control_orchestration() {
        let mut inner = Inner::default();
        inner.app_grants.insert(
            "ordinary".into(),
            Grant {
                window: "main".into(),
                session: "ordinary".into(),
                cwd: "/repo".into(),
                token: "app-token".into(),
            },
        );
        assert!(matches!(
            request_grant(&inner, "app", "app-token"),
            Err(error) if error.to_string() == APP_TURN_INACTIVE
        ));
        inner.active.insert(
            "ordinary".into(),
            ActiveTurn {
                window: "main".into(),
                cwd: "/repo".into(),
                app_allowed: true,
            },
        );
        assert!(request_grant(&inner, "app", "app-token").is_ok());
        assert!(request_grant(&inner, "control", "app-token").is_err());
        inner.active.get_mut("ordinary").unwrap().app_allowed = false;
        assert!(request_grant(&inner, "app", "app-token").is_err());
        inner.active.remove("ordinary");
        assert!(request_grant(&inner, "app", "app-token").is_err());
    }
    #[test]
    fn app_token_survives_normal_turns_but_only_works_when_opted_in() {
        let mut inner = Inner::default();
        assert!(inner.prepare_app_grant("ordinary", "main", "/repo"));
        let token = inner.app_grants["ordinary"].token.clone();
        inner.active.insert(
            "ordinary".into(),
            ActiveTurn {
                window: "main".into(),
                cwd: "/repo".into(),
                app_allowed: false,
            },
        );
        assert!(request_grant(&inner, "app", &token).is_err());
        assert!(inner.prepare_app_grant("ordinary", "main", "/repo"));
        assert_eq!(inner.app_grants["ordinary"].token, token);
        inner.grants.insert(
            "ordinary".into(),
            Grant {
                window: "main".into(),
                session: "ordinary".into(),
                cwd: "/repo".into(),
                token: "control-token".into(),
            },
        );
        assert!(!inner.prepare_app_grant("ordinary", "main", "/repo"));
        inner.active.get_mut("ordinary").unwrap().app_allowed = true;
        assert!(request_grant(&inner, "app", &token).is_err());
        inner.grants.remove("ordinary");
        assert!(inner.prepare_app_grant("ordinary", "main", "/repo"));
        assert_eq!(inner.app_grants["ordinary"].token, token);
        inner.active.get_mut("ordinary").unwrap().app_allowed = true;
        assert!(request_grant(&inner, "app", &token).is_ok());
        inner.active.remove("ordinary");
        assert!(request_grant(&inner, "app", &token).is_err());
    }
    /// Measures the work `control_save`/`control_load` used to put on the UI
    /// thread: parse near the 8 MB cap, write it to SQLite, read it back.
    /// `cargo test orchestration_save_bench -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn orchestration_save_bench() {
        use std::time::Instant;
        let mut tasks = Vec::new();
        for index in 0..32_000 {
            tasks.push(format!(
                r#"{{"id":"task-{index}","sessionId":"session-{index}","title":"Implement the orchestration panel section {index}","harness":"opencode","model":"claude-sonnet-4","status":"completed","summary":"The worker finished the task and reported its changes."}}"#
            ));
        }
        let state = format!(r#"{{"status":"active","tasks":[{}]}}"#, tasks.join(","));
        println!("state_bytes={}", state.len());

        let started = Instant::now();
        let run: Value = serde_json::from_str(&state).unwrap();
        println!("parse_ms={}", started.elapsed().as_millis());

        let path = std::env::temp_dir().join(format!(
            "kernelcode-orchestration-bench-{}.sqlite",
            uuid::Uuid::new_v4().simple()
        ));
        let store = crate::session_store::SessionStore::open(path.clone()).unwrap();
        let conn = store.lock_conn().unwrap();

        let started = Instant::now();
        crate::session_store::save_orchestration(&conn, "lead", &run).unwrap();
        println!("save_ms={}", started.elapsed().as_millis());

        use rusqlite::OptionalExtension;
        let started = Instant::now();
        let loaded: Option<String> = conn
            .query_row(
                "SELECT state FROM orchestration_runs WHERE lead_id=?1",
                ["lead"],
                |row| row.get(0),
            )
            .optional()
            .unwrap();
        println!("load_ms={}", started.elapsed().as_millis());
        assert_eq!(loaded.map(|value| value.len()), Some(state.len()));
        drop(conn);
        drop(store);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn comparison_keys_preserve_posix_case() {
        assert_eq!(comparison_path(Path::new("/tmp/Foo")), "/tmp/Foo");
        assert_ne!(
            comparison_path(Path::new("/tmp/Foo")),
            comparison_path(Path::new("/tmp/foo"))
        );
    }

    #[test]
    fn workers_get_distinct_private_scratch_and_matching_temp_environment() {
        let first = create_worker_scratch().unwrap();
        let second = create_worker_scratch().unwrap();
        assert_ne!(first, second);
        assert!(first.is_absolute());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                std::fs::metadata(&first).unwrap().permissions().mode() & 0o777,
                0o700
            );
        }
        let mut cmd = Command::new("unused");
        configure_worker_scratch(&mut cmd, &first);
        for key in ["TMPDIR", "TMP", "TEMP"] {
            assert!(cmd
                .get_envs()
                .any(|(name, value)| name == key && value == Some(first.as_os_str())));
        }
        let new_file = first.join("new/helper.py");
        assert_eq!(
            control_write_path(new_file.to_string_lossy().into_owned()).unwrap(),
            new_file.to_string_lossy().into_owned()
        );
        assert!(control_write_path("relative.py".into()).is_err());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&second, first.join("escape")).unwrap();
            let resolved = control_write_path(
                first
                    .join("escape/helper.py")
                    .to_string_lossy()
                    .into_owned(),
            )
            .unwrap();
            assert_eq!(resolved, second.join("helper.py").to_string_lossy());
            std::os::unix::fs::symlink(first.join("missing"), first.join("dangling")).unwrap();
            assert!(control_write_path(
                first
                    .join("dangling/helper.py")
                    .to_string_lossy()
                    .into_owned()
            )
            .is_err());
        }
        std::fs::remove_dir_all(first).unwrap();
        std::fs::remove_dir_all(second).unwrap();
    }

    #[test]
    fn closing_a_window_releases_ordinary_turns_and_owned_orchestration() {
        let mut inner = Inner::default();
        for (id, window) in [
            ("ordinary", "closing"),
            ("lead", "closing"),
            ("other", "open"),
        ] {
            inner.active.insert(
                id.into(),
                ActiveTurn {
                    window: window.into(),
                    cwd: format!("/{id}"),
                    app_allowed: false,
                },
            );
        }
        for (id, window) in [("lead", "closing"), ("other", "open")] {
            inner.grants.insert(
                id.into(),
                Grant {
                    window: window.into(),
                    session: id.into(),
                    cwd: format!("/{id}"),
                    token: id.into(),
                },
            );
        }
        inner.workers.insert("worker".into(), "lead".into());
        inner.workers.insert("other-worker".into(), "other".into());
        let (reply, response) = mpsc::channel();
        inner.pending.insert(
            "pending".into(),
            Pending {
                window: "closing".into(),
                reply,
            },
        );
        let (reply, other_response) = mpsc::channel();
        inner.pending.insert(
            "other-pending".into(),
            Pending {
                window: "open".into(),
                reply,
            },
        );

        assert_eq!(
            inner.close_window("closing"),
            ["lead", "ordinary", "worker"]
        );
        assert_eq!(inner.active.len(), 1);
        assert_eq!(inner.active["other"].window, "open");
        assert_eq!(inner.grants.len(), 1);
        assert!(inner.grants.contains_key("other"));
        assert_eq!(inner.workers.len(), 1);
        assert_eq!(inner.workers["other-worker"], "other");
        assert_eq!(response.try_recv().unwrap()["ok"], false);
        assert!(other_response.try_recv().is_err());
        assert!(inner.pending.contains_key("other-pending"));
        assert!(inner.close_window("closing").is_empty());
    }

    #[test]
    fn scopes_reject_escape_and_resolve_new_files() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir_all(&root).unwrap();
        assert!(resolve_scope(&root, "../escape").is_err());
        assert!(resolve_scope(&root, "/absolute").is_err());
        assert!(control_scopes(
            root.to_string_lossy().into_owned(),
            vec!["../escape".into()]
        )
        .unwrap_err()
        .to_string()
        .contains("Invalid write scope \"../escape\""));
        assert!(resolve_scope(&root, "src/new.ts")
            .unwrap()
            .ends_with("/src/new.ts"));
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(std::env::temp_dir(), root.join("outside")).unwrap();
            assert!(resolve_scope(&root, "outside/file").is_err());
        }
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn checkout_reservations_include_nested_folders() {
        assert!(paths_overlap("/repo", "/repo/src"));
        assert!(paths_overlap("/repo/src", "/repo"));
        assert!(!paths_overlap("/repo", "/repo2"));
    }

    #[test]
    fn control_credential_roundtrip_write_read_remove() {
        let cwd = format!("/tmp/kernelcode-test-{}", uuid::Uuid::new_v4().simple());
        write_control_credential(&cwd, "127.0.0.1:9123", "token-a").unwrap();
        assert_eq!(
            read_control_credential(&cwd),
            Some(("127.0.0.1:9123".into(), "token-a".into()))
        );
        remove_control_credential(&cwd);
        assert!(read_control_credential(&cwd).is_none());
    }

    #[test]
    fn control_credential_files_are_keyed_per_checkout_and_owner_only() {
        use std::os::unix::fs::PermissionsExt;
        let first = format!("/tmp/kernelcode-test-{}", uuid::Uuid::new_v4().simple());
        let second = "/tmp/kernelcode-different-checkout";
        let path = control_credential_path(&first).unwrap();
        assert_eq!(path.extension().and_then(|e| e.to_str()), Some("json"));
        assert_eq!(path.file_name().and_then(|n| n.to_str()).unwrap().len(), 69);
        assert_ne!(path, control_credential_path(second).unwrap());
        write_control_credential(&first, "127.0.0.1:1", "token-b").unwrap();
        write_control_credential(second, "127.0.0.1:2", "token-c").unwrap();
        let mode = path.metadata().unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
        let dir_mode = control_credential_dir()
            .unwrap()
            .metadata()
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(dir_mode & 0o777, 0o700);
        assert!(read_control_credential(second).is_some());
        assert_ne!(
            read_control_credential(&first).unwrap(),
            read_control_credential(second).unwrap()
        );
        // Rewrites overwrite rather than accumulating: the token rotates on a
        // second enable for the same checkout.
        write_control_credential(&first, "127.0.0.1:1", "token-d").unwrap();
        assert_eq!(read_control_credential(&first).unwrap().1, "token-d");
        remove_control_credential(&first);
        remove_control_credential(second);
    }

    #[cfg(unix)]
    #[test]
    fn control_credential_dir_rejects_a_symlink() {
        let base = std::env::temp_dir().join(format!(
            "kernelcode-control-base-{}",
            uuid::Uuid::new_v4().simple()
        ));
        let target = base.join("target");
        std::fs::create_dir_all(&target).unwrap();
        std::os::unix::fs::symlink(&target, base.join("kernelcode-control")).unwrap();
        assert!(control_credential_dir_in(&base).is_err());
        std::fs::remove_dir_all(base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn control_credential_read_rejects_a_symlink() {
        let cwd = format!("/tmp/kernelcode-test-{}", uuid::Uuid::new_v4().simple());
        let path = control_credential_path(&cwd).unwrap();
        let target = std::env::temp_dir().join(format!(
            "kernelcode-control-target-{}",
            uuid::Uuid::new_v4().simple()
        ));
        let payload = json!({
            "cwd": cwd,
            "endpoint": "127.0.0.1:9123",
            "token": "token-a",
        });
        std::fs::write(&target, payload.to_string()).unwrap();
        std::os::unix::fs::symlink(&target, &path).unwrap();
        assert!(read_control_credential(&cwd).is_none());
        let _ = std::fs::remove_file(&path);
        let _ = std::fs::remove_file(&target);
    }

    #[test]
    fn notes_tokens_are_notes_only_and_tied_to_the_session() {
        let mut inner = Inner::default();
        let token = inner.prepare_notes_grant("ordinary", "main", "/repo");
        assert_eq!(
            token,
            inner.prepare_notes_grant("ordinary", "main", "/repo")
        );
        assert!(request_grant(&inner, "notes", &token).is_ok());
        for namespace in ["app", "control"] {
            assert!(
                request_grant(&inner, namespace, &token).is_err(),
                "notes token must not grant {namespace}"
            );
        }
        assert!(request_grant(&inner, "notes", "some-other-token").is_err());
        inner.close_window("main");
        assert!(request_grant(&inner, "notes", &token).is_err());
    }

    #[test]
    fn only_notes_read_actions_pass_the_server_guard() {
        for action in NOTES_ACTIONS {
            assert!(action_allowed("notes", action));
            assert!(action_allowed("app", action));
        }
        for action in [
            "notes.write",
            "sessions.list",
            "worktrees.list",
            "artifacts.read",
        ] {
            assert!(!action_allowed("notes", action), "{action} must be denied");
        }
    }
}
