use serde_json::{json, Value};

use super::client::with_retry_hint;
use super::mode::{Mode, ACTIONS};
use super::parse::{parse_args, parse_args_for, parse_args_for_mode, Parsed};
use super::usage::{app_help, help, notes_help, quoted};
use crate::control::NOTES_ACTIONS;

fn args(values: &[&str]) -> Vec<String> {
    values.iter().map(|s| s.to_string()).collect()
}
fn call(values: &[&str]) -> Result<(String, Value, String), String> {
    match parse_args(&args(values))? {
        Parsed::Call(action, input, id) => Ok((action, input, id)),
        Parsed::Help => Err("help".into()),
    }
}
#[test]
fn validates_inputs_without_invoking_a_shell() {
    let (_, input, id) = call(&[
        "delegate",
        "--json",
        r#"{"prompt":"$(touch nope) `hello`\nnext"}"#,
        "--request-id",
        "retry-1",
    ])
    .unwrap();
    assert_eq!(id, "retry-1");
    assert_eq!(input["prompt"], "$(touch nope) `hello`\nnext");
    assert!(call(&["delegate", "--json", "[]"]).is_err());
    assert!(call(&["delegate", "--json", "{}", "--json", "{}"]).is_err());
    assert!(call(&["unknown"]).is_err());
}
#[test]
fn explains_help_and_malformed_invocations() {
    assert!(matches!(parse_args(&args(&[])), Ok(Parsed::Help)));
    assert!(matches!(parse_args(&args(&["--help"])), Ok(Parsed::Help)));
    // Agents commonly probe a subcommand for its own usage text.
    assert!(matches!(
        parse_args(&args(&["delegate", "--help"])),
        Ok(Parsed::Help)
    ));
    assert!(call(&["get", r#"{"taskId":"x"}"#])
        .unwrap_err()
        .contains("--json"));
    assert!(call(&["get", "--json"]).unwrap_err().contains("--help"));
    assert!(call(&["get", "--taskId", "x"])
        .unwrap_err()
        .contains("Unknown option"));
    assert!(call(&["get", "--json", "{taskId}"])
        .unwrap_err()
        .contains("Invalid JSON"));
}
#[test]
fn help_names_every_action_and_the_real_executable() {
    let text = help();
    for action in ACTIONS {
        assert!(text.contains(action), "help omits {action}");
    }
    assert!(!text.contains("{exe}"));
    assert!(text.contains("--request-id"));
}
#[test]
fn quotes_the_control_path_only_when_the_shell_needs_it() {
    assert_eq!(
        quoted("/usr/local/bin/kernelcode"),
        "/usr/local/bin/kernelcode"
    );
    assert_eq!(quoted("/Users/a b/KernelCode"), "'/Users/a b/KernelCode'");
    // A backslash escapes in a POSIX shell, so bare would rewrite the path.
    assert_eq!(quoted("/Users/a\\b/KernelCode"), "'/Users/a\\b/KernelCode'");
    assert_eq!(
        quoted("/Users/it's/KernelCode"),
        r"'/Users/it'\''s/KernelCode'"
    );
}
#[test]
fn app_mode_exposes_only_app_actions_and_safe_request_ids() {
    assert!(matches!(
        parse_args_for(&args(&["notes.list"]), true),
        Ok(Parsed::Call(_, _, _))
    ));
    for action in [
        "sessions.read",
        "sessions.send",
        "sessions.draft",
        "sessions.stop",
        "sessions.archive",
        "sessions.delete",
    ] {
        assert!(matches!(
            parse_args_for(&args(&[action, "--json", r#"{"sessionId":"other"}"#]), true),
            Ok(Parsed::Call(_, _, _))
        ));
        assert!(app_help().contains(action));
        assert!(parse_args_for(&args(&[action]), false).is_err());
    }
    assert!(app_help().contains("draft:true"));
    assert!(app_help().contains("inherit this"));
    assert!(parse_args_for(&args(&["delegate"]), true).is_err());
    assert!(parse_args_for(&args(&["sessions.start", "--request-id", "bad/id"]), true).is_err());
    assert!(app_help().contains("notes.read"));
    assert!(app_help().contains("notes.write"));
    for action in [
        "worktrees.list",
        "worktrees.create",
        "artifacts.list",
        "artifacts.read",
        "artifacts.write",
    ] {
        assert!(matches!(
            parse_args_for(&args(&[action]), true),
            Ok(Parsed::Call(_, _, _))
        ));
        assert!(app_help().contains(action));
    }
    assert!(app_help().contains(r#""kind":"document""#));
    assert!(app_help().contains("Artifacts are separate from Notes"));
}

#[test]
fn inactive_app_turn_does_not_suggest_retries() {
    let denied = with_retry_hint(json!({"ok":false,"retryable":false}), "id-1");
    assert!(denied.get("retryWith").is_none());
    assert!(denied.get("requestId").is_none());
    let uncertain = with_retry_hint(json!({"ok":false,"error":"timeout"}), "id-1");
    assert_eq!(uncertain["retryWith"], "--request-id id-1");
}

#[test]
fn app_mode_accepts_chat_cards_and_documents_every_type() {
    for input in [
        r#"{"type":"pr","repo":"owner/repo","number":123}"#,
        r#"{"type":"session","sessionId":"other"}"#,
        r#"{"type":"choices","options":["Review","Ship"]}"#,
        r#"{"type":"habit","name":"Check CI","instructions":"Check CI","schedule":{"kind":"daily","time":"09:00"}}"#,
    ] {
        assert!(matches!(
            parse_args_for(&args(&["chat.card", "--json", input]), true),
            Ok(Parsed::Call(action, parsed_input, _))
                if action == "chat.card"
                    && parsed_input == serde_json::from_str::<Value>(input).unwrap()
        ));
    }
    assert!(parse_args_for(&args(&["chat.card"]), false).is_err());
    let help = app_help();
    assert!(help.contains("chat.card"));
    for kind in ["pr", "session", "choices", "habit"] {
        assert!(help.contains(&format!(r#""type":"{kind}""#)));
    }
}

#[test]
fn app_mode_exposes_soul_actions_and_documents_requested_updates() {
    for (action, input) in [
        ("soul.read", r#"{}"#),
        (
            "soul.update",
            r##"{"text":"# Soul\n","expectedHash":"old-hash"}"##,
        ),
    ] {
        assert!(matches!(
            parse_args_for(&args(&[action, "--json", input]), true),
            Ok(Parsed::Call(parsed_action, parsed_input, _))
                if parsed_action == action
                    && parsed_input == serde_json::from_str::<Value>(input).unwrap()
        ));
        assert!(parse_args_for(&args(&[action]), false).is_err());
        assert!(app_help().contains(action));
    }
    assert!(app_help().contains("only when the user asks"));
    assert!(app_help().contains("expectedHash"));
    assert!(app_help().contains("Habit runs and other sessions cannot change"));
}

#[test]
fn notes_mode_allows_only_the_two_read_actions() {
    for action in NOTES_ACTIONS {
        assert!(matches!(
            parse_args_for_mode(&args(&[action]), Mode::Notes),
            Ok(Parsed::Call(_, _, _))
        ));
        assert!(notes_help().contains(action));
    }
    for action in [
        "notes.write",
        "sessions.list",
        "sessions.read",
        "worktrees.list",
        "artifacts.read",
        "control_enable",
    ] {
        assert!(
            parse_args_for_mode(&args(&[action]), Mode::Notes).is_err(),
            "{action} must be denied to a notes token"
        );
        assert!(!notes_help().contains(action));
    }
    assert!(notes_help().contains("KERNELCODE_NOTES_TOKEN"));
    assert!(parse_args_for_mode(
        &args(&["notes.read", "--request-id", "bad/id"]),
        Mode::Notes
    )
    .is_err());
    assert!(parse_args_for_mode(&args(&["notes.read"]), Mode::Control).is_err());
}
