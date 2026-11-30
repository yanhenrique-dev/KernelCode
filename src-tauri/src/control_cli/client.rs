//! Transport to the running app: credentials, one request line, one reply line.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::time::Duration;

use serde_json::{json, Value};

use super::mode::Mode;
use super::parse::{parse_args_for_mode, Parsed};
use super::usage::{app_help, help, notes_help};

pub fn run(args: Vec<String>) -> i32 {
    run_mode(args, Mode::Control)
}

pub fn run_app(args: Vec<String>) -> i32 {
    run_mode(args, Mode::App)
}

pub fn run_notes(args: Vec<String>) -> i32 {
    run_mode(args, Mode::Notes)
}

fn run_mode(args: Vec<String>, mode: Mode) -> i32 {
    let parsed = match parse_args_for_mode(&args, mode) {
        Ok(parsed) => parsed,
        Err(error) => {
            println!("{}", json!({"ok": false, "error": error}));
            return 1;
        }
    };
    let (action, input, request_id) = match parsed {
        Parsed::Help => {
            println!(
                "{}",
                match mode {
                    Mode::Control => help(),
                    Mode::App => app_help(),
                    Mode::Notes => notes_help(),
                }
            );
            return 0;
        }
        Parsed::Call(action, input, request_id) => (action, input, request_id),
    };
    match send(&action, &input, &request_id, mode) {
        Ok(mut value) => {
            if value.get("ok").and_then(Value::as_bool) == Some(true) {
                println!("{value}");
                return 0;
            }
            value = with_retry_hint(value, &request_id);
            println!("{value}");
            1
        }
        Err(Failure { error, sent }) => {
            // The call may have reached the run even though its answer was
            // lost. Hand back the request ID so a retry cannot duplicate it.
            let mut response = json!({"ok": false, "error": error});
            if sent {
                response["requestId"] = json!(request_id);
                response["retryWith"] = json!(format!("--request-id {request_id}"));
            }
            println!("{response}");
            1
        }
    }
}

pub(super) fn with_retry_hint(mut value: Value, request_id: &str) -> Value {
    // A denied app call never reached the executor. Repeating the same ID
    // cannot grant access, and suggesting it sends agents in loops.
    if value.get("retryable").and_then(Value::as_bool) == Some(false) {
        return value;
    }
    if let Some(object) = value.as_object_mut() {
        object
            .entry("requestId")
            .or_insert_with(|| json!(request_id));
        object
            .entry("retryWith")
            .or_insert_with(|| json!(format!("--request-id {request_id}")));
    }
    value
}

struct Failure {
    error: String,
    /// The request was already on the wire, so the run may have applied it.
    sent: bool,
}
fn unsent(error: impl Into<String>) -> Failure {
    Failure {
        error: error.into(),
        sent: false,
    }
}
fn sent(error: impl Into<String>) -> Failure {
    Failure {
        error: error.into(),
        sent: true,
    }
}

/// Credentials for a control/app call, in priority order:
/// 1. environment variables (agents spawned by KernelCode),
/// 2. control mode only: the per-checkout credential file the app writes on
///    `control_enable`, keyed by the canonical current directory.
fn resolve_credentials(mode: Mode) -> Result<(String, String), Failure> {
    let endpoint_env = std::env::var(mode.endpoint_env());
    let token_env = std::env::var(mode.token_env());
    if let (Ok(endpoint), Ok(token)) = (&endpoint_env, &token_env) {
        return Ok((endpoint.clone(), token.clone()));
    }
    if mode == Mode::Control {
        if let Ok(cwd) = std::env::current_dir().and_then(std::fs::canonicalize) {
            if let Some((endpoint, token)) =
                crate::control::read_control_credential(&crate::control::comparison_path(&cwd))
            {
                return Ok((endpoint, token));
            }
        }
    }
    if endpoint_env.is_err() {
        Err(unsent(match mode {
            Mode::Control => {
                "No KernelCode connection. Confirm the Orchestrator proposal in KernelCode first."
            }
            Mode::App => "No KernelCode app connection. Start this agent turn in KernelCode.",
            Mode::Notes => {
                "No KernelCode notes connection. Enable notes access in KernelCode first."
            }
        }))
    } else {
        Err(unsent(
            "No KernelCode session credential. Start the agent from KernelCode.",
        ))
    }
}

fn send(action: &str, input: &Value, request_id: &str, mode: Mode) -> Result<Value, Failure> {
    // Spawned agents get credentials through the environment. A lead that
    // KernelCode did not spawn (an external server, say, started by systemd)
    // never sees those envs, so control mode falls back to the per-checkout
    // credential file the app writes when the Orchestrator proposal is
    // confirmed. App mode needs an actively enabled turn and has no fallback.
    let (endpoint, token) = resolve_credentials(mode)?;
    let address: SocketAddr = endpoint
        .parse()
        .map_err(|_| unsent("Invalid KernelCode endpoint"))?;
    if !address.ip().is_loopback() {
        return Err(unsent("KernelCode control only connects to localhost"));
    }
    let mut stream = TcpStream::connect_timeout(&address, Duration::from_secs(3))
        .map_err(|error| {
            unsent(format!(
                "Cannot connect to KernelCode at {address}: {error}. The app may have restarted, or this agent's sandbox may be blocking localhost."
            ))
        })?;
    stream
        .set_read_timeout(Some(Duration::from_secs(40)))
        .map_err(|e| unsent(e.to_string()))?;
    stream
        .set_write_timeout(Some(Duration::from_secs(5)))
        .map_err(|e| unsent(e.to_string()))?;
    writeln!(
        stream,
        "{}",
        json!({"token":token,"action":action,"input":input,"requestId":request_id,"namespace":mode.namespace()})
    )
    .map_err(|e| sent(e.to_string()))?;
    let mut line = String::new();
    let max_response: u64 = if mode == Mode::Control {
        2_000_000
    } else {
        4_000_000
    };
    BufReader::new(stream)
        .take(max_response + 1)
        .read_line(&mut line)
        .map_err(|e| sent(format!("No reply from KernelCode: {e}")))?;
    if line.len() > max_response as usize {
        return Err(sent("KernelCode response is too large"));
    }
    serde_json::from_str(&line).map_err(|_| sent("KernelCode returned an invalid response"))
}
