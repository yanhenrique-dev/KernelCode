//! Behavior pins for the control module.

use std::path::Path;
use std::process::Command;
use std::sync::mpsc;

use serde_json::{json, Value};

use super::commands::{control_scopes, control_write_path};
use super::credentials::{
    control_credential_dir, control_credential_dir_in, control_credential_path,
    read_control_credential, remove_control_credential, write_control_credential,
};
use super::model::{ActiveTurn, Grant, Inner, Pending};
use super::permissions::{
    action_allowed, comparison_path, paths_overlap, request_grant, resolve_scope, token_eq,
    APP_TURN_INACTIVE, NOTES_ACTIONS,
};
use super::scratch::{configure_worker_scratch, create_worker_scratch};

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

#[cfg(unix)]
#[test]
fn scopes_reject_dangling_symlink_escapes() {
    struct TempTree(std::path::PathBuf);
    impl Drop for TempTree {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    let outside = std::env::temp_dir().join(format!(
        "kernelcode-scope-outside-{}",
        uuid::Uuid::new_v4().simple()
    ));
    std::fs::create_dir_all(&outside).unwrap();
    let _outside = TempTree(outside.clone());
    let root = std::env::temp_dir().join(format!(
        "kernelcode-scope-root-{}",
        uuid::Uuid::new_v4().simple()
    ));
    std::fs::create_dir_all(&root).unwrap();
    let _root = TempTree(root.clone());

    // The target does not exist, so `Path::exists` reports the link as missing
    // and a write through it would create the file outside the checkout.
    let target = outside.join("authorized_keys");
    std::os::unix::fs::symlink(&target, root.join("link")).unwrap();
    assert!(!target.exists());

    for scope in ["link", "link/"] {
        let error = resolve_scope(&root, scope).unwrap_err();
        assert!(
            error.to_string().contains("dangling symlink"),
            "unexpected error for {scope}: {error}"
        );
    }
    assert!(resolve_scope(&root, "src/new.ts")
        .unwrap()
        .ends_with("/src/new.ts"));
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
