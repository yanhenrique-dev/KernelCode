//! OpenCode MCP server configuration.
//!
//! `server_from_json` accepts both the standard `mcpServers` envelope and a
//! bare server object, `opencode_config_path` picks the file to edit, and
//! `normalize_opencode_server` maps the accepted input onto the persisted
//! OpenCode v2 shape before `config_edit` writes it.

use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::error::{AppError, AppResult};
use crate::opencode_paths;

use super::config_edit::{add_opencode_server, write_json_config};

pub(super) fn server_from_json(name: &str, config: &str) -> AppResult<(String, Value)> {
    let value: Value = serde_json::from_str(config).map_err(|e| format!("Invalid JSON: {e}"))?;
    let (name, mut server) = if let Some(servers) = value.get("mcpServers") {
        let servers = servers.as_object().ok_or("mcpServers must be an object")?;
        if servers.len() != 1 {
            return Err("Add one server at a time".into());
        }
        let (server_name, server) = servers.iter().next().ok_or("Add one server at a time")?;
        if !name.trim().is_empty() && name.trim() != server_name {
            return Err("Name does not match the mcpServers entry".into());
        }
        (server_name.clone(), server.clone())
    } else {
        (name.trim().to_owned(), value)
    };
    if name.is_empty() || name.chars().any(char::is_control) {
        return Err("Server name cannot be empty or contain control characters".into());
    }
    if !server.is_object() {
        return Err("Server configuration must be an object".into());
    }
    if let Some(parts) = server.get("command").and_then(Value::as_array) {
        let parts = parts
            .iter()
            .map(|part| {
                part.as_str()
                    .filter(|text| !text.is_empty())
                    .map(str::to_owned)
            })
            .collect::<Option<Vec<_>>>()
            .ok_or("OpenCode command must contain non-empty strings")?;
        let (command, args) = parts
            .split_first()
            .ok_or("OpenCode command cannot be empty")?;
        let object = server
            .as_object_mut()
            .ok_or("Server configuration must be an object")?;
        if object.contains_key("args") {
            return Err("Use either a command array or separate args".into());
        }
        object.insert("command".into(), Value::String(command.clone()));
        object.insert("args".into(), serde_json::json!(args));
    }
    let command = server
        .get("command")
        .and_then(Value::as_str)
        .is_some_and(|s| !s.is_empty());
    let url = server
        .get("url")
        .and_then(Value::as_str)
        .is_some_and(|s| !s.is_empty());
    if command == url {
        return Err("Server needs either a command or a URL".into());
    }
    Ok((name, server))
}

pub(super) fn opencode_config_path(
    project: &Path,
    scope: &str,
    override_path: Option<&Path>,
) -> AppResult<PathBuf> {
    if let Some(path) = override_path.filter(|_| scope == "user") {
        return Ok(path.to_path_buf());
    }
    let directory = if scope == "user" {
        opencode_paths::opencode_config_dir()
    } else {
        project.to_path_buf()
    };
    let candidates: &[&str] = if scope == "user" {
        &["opencode.json", "opencode.jsonc"]
    } else {
        &[
            "opencode.json",
            "opencode.jsonc",
            ".opencode/opencode.json",
            ".opencode/opencode.jsonc",
        ]
    };
    for name in candidates {
        let path = directory.join(name);
        if scope == "project" {
            reject_symlinked_project_config(project, &path)?;
        }
        if path.exists() {
            return Ok(path);
        }
    }
    let fallback = directory.join("opencode.json");
    if scope == "project" {
        reject_symlinked_project_config(project, &fallback)?;
    }
    Ok(fallback)
}

/// Reject symlinks in any component below `project` before the config is read
/// or written. `Path::exists()` follows symlinks, so a `.opencode` link to the
/// user config directory would otherwise redirect a project-scope write into
/// the global file.
fn reject_symlinked_project_config(project: &Path, path: &Path) -> AppResult<()> {
    let relative = path
        .strip_prefix(project)
        .map_err(|_| AppError::from("Invalid project config path"))?;
    let mut current = project.to_path_buf();
    for part in relative.iter() {
        current.push(part);
        match std::fs::symlink_metadata(&current) {
            Ok(metadata) if metadata.file_type().is_symlink() => {
                return Err(AppError::from(format!(
                    "Refusing to write through a symlinked project config: {}",
                    current.display()
                )));
            }
            Ok(_) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => break,
            Err(error) => return Err(AppError::from(error.to_string())),
        }
    }
    Ok(())
}

fn normalize_opencode_server(server: Value) -> AppResult<Value> {
    let mut object = server
        .as_object()
        .ok_or("Server configuration must be an object")?
        .clone();
    let local = object.get("command").is_some();
    let allowed: &[&str] = if local {
        &[
            "type",
            "command",
            "args",
            "env",
            "environment",
            "enabled",
            "disabled",
            "cwd",
            "timeout",
            "codemode",
            "protocol",
        ]
    } else {
        &[
            "type", "url", "headers", "enabled", "disabled", "oauth", "timeout", "codemode",
            "protocol",
        ]
    };
    if let Some(key) = object.keys().find(|key| !allowed.contains(&key.as_str())) {
        return Err(format!("OpenCode configuration cannot preserve '{key}'").into());
    }
    let kind = object
        .remove("type")
        .and_then(|value| value.as_str().map(str::to_owned));
    if local {
        if !matches!(kind.as_deref(), None | Some("stdio") | Some("local")) {
            return Err("OpenCode local server type must be local".into());
        }
        let command = object
            .remove("command")
            .ok_or("Local server needs a command")?;
        let mut parts = if let Some(command) = command.as_str() {
            vec![Value::String(command.to_owned())]
        } else {
            command
                .as_array()
                .cloned()
                .ok_or("OpenCode command must be an array or string")?
        };
        if let Some(args) = object.remove("args") {
            parts.extend(
                args.as_array()
                    .ok_or("args must be an array")?
                    .iter()
                    .cloned(),
            );
        }
        if parts.is_empty()
            || parts
                .iter()
                .any(|part| part.as_str().is_none_or(str::is_empty))
        {
            return Err("OpenCode command must contain non-empty strings".into());
        }
        if object.contains_key("env") && object.contains_key("environment") {
            return Err("Use either env or environment".into());
        }
        if let Some(environment) = object
            .remove("env")
            .or_else(|| object.remove("environment"))
        {
            let values = environment
                .as_object()
                .ok_or("environment must be an object")?;
            if values.values().any(|value| !value.is_string()) {
                return Err("environment values must be strings".into());
            }
            object.insert("environment".into(), environment);
        }
        object.insert("command".into(), Value::Array(parts));
        object.insert("type".into(), Value::String("local".into()));
    } else {
        if !matches!(
            kind.as_deref(),
            None | Some("http") | Some("sse") | Some("remote")
        ) {
            return Err("OpenCode remote server type must be remote".into());
        }
        let url = object
            .get("url")
            .and_then(Value::as_str)
            .ok_or("Remote server needs a URL")?;
        let parsed = url::Url::parse(url).map_err(|_| "Invalid server URL")?;
        if !matches!(parsed.scheme(), "http" | "https") {
            return Err("MCP URL must use HTTP or HTTPS".into());
        }
        object.insert("type".into(), Value::String("remote".into()));
    }
    if let Some(enabled) = object.remove("enabled") {
        object.insert(
            "disabled".into(),
            Value::Bool(!enabled.as_bool().ok_or("enabled must be a boolean")?),
        );
    }
    Ok(Value::Object(object))
}

pub(super) fn is_opencode_timeout_settings(value: &Value) -> bool {
    value.as_object().is_some_and(|timeouts| {
        timeouts.iter().all(|(key, value)| {
            matches!(key.as_str(), "startup" | "catalog" | "execution")
                && value
                    .as_f64()
                    .is_some_and(|milliseconds| milliseconds > 0.0 && milliseconds.fract() == 0.0)
        })
    })
}

pub(super) fn write_opencode_server(path: &Path, name: &str, server: Value) -> AppResult<()> {
    let server = normalize_opencode_server(server)?;
    write_json_config(path, |raw| add_opencode_server(raw, name, server))
}
