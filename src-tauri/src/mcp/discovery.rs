//! Discovery of the MCP servers configured for a project.
//!
//! User and project `opencode.json`/`opencode.jsonc` files are scanned, with
//! OpenCode v2's nested `mcp.servers` layout taking precedence over the flat
//! `mcp.<name>` entries written by older versions. Credentials are never
//! copied into the returned connections.

use std::path::Path;

use serde_json::Value;

use super::config::is_opencode_timeout_settings;
use super::model::McpConnection;

pub(super) fn discover(
    home: &Path,
    project: &Path,
    opencode_config: Option<&Path>,
    config_dir: Option<&Path>,
) -> Vec<McpConnection> {
    let mut connections = Vec::new();
    let config_dir = config_dir
        .map(Path::to_path_buf)
        .unwrap_or_else(crate::opencode_paths::opencode_config_dir);
    for file in ["opencode.json", "opencode.jsonc"] {
        add_json_file(
            &mut connections,
            "opencode",
            "user",
            &config_dir.join(file),
            "mcp",
        );
    }
    if let Some(custom) = opencode_config {
        add_json_file(&mut connections, "opencode", "user", custom, "mcp");
    }

    // Project configuration is inherited from parent directories. Stop at the
    // repository boundary so an unrelated parent project is not shown.
    for directory in project.ancestors() {
        if directory == home {
            break;
        }
        for file in [
            "opencode.json",
            "opencode.jsonc",
            ".opencode/opencode.json",
            ".opencode/opencode.jsonc",
        ] {
            add_json_file(
                &mut connections,
                "opencode",
                "project",
                &directory.join(file),
                "mcp",
            );
        }
        if directory.join(".git").exists() {
            break;
        }
    }
    connections.sort_by(|a, b| {
        (&a.provider, &a.name, &a.scope, &a.config_path).cmp(&(
            &b.provider,
            &b.name,
            &b.scope,
            &b.config_path,
        ))
    });
    connections
}

fn add_json_file(
    connections: &mut Vec<McpConnection>,
    provider: &str,
    scope: &str,
    path: &Path,
    key: &str,
) {
    if let Some(config) = read_json(path) {
        add_json_servers(connections, provider, scope, path, config.get(key));
    }
}

pub(super) fn add_json_servers(
    connections: &mut Vec<McpConnection>,
    provider: &str,
    scope: &str,
    path: &Path,
    servers: Option<&Value>,
) {
    let Some(root) = servers.and_then(Value::as_object) else {
        return;
    };
    // OpenCode v2 stores servers under `mcp.servers`, but still merges flat
    // `mcp.<name>` entries written by older versions. Read both, with the
    // nested entry winning when a name appears twice.
    let nested = if provider == "opencode" {
        root.get("servers")
            .and_then(Value::as_object)
            .filter(|nested| {
                !is_server_config_value(&root["servers"]) && nested.values().all(Value::is_object)
            })
    } else {
        None
    };

    let mut seen = std::collections::HashSet::new();
    if let Some(nested) = nested {
        for (name, config) in nested {
            push_json_server(connections, provider, scope, path, name, config, &mut seen);
        }
    }
    for (name, config) in root {
        if nested.is_some() && name == "servers" {
            continue;
        }
        push_json_server(connections, provider, scope, path, name, config, &mut seen);
    }
}

fn push_json_server(
    connections: &mut Vec<McpConnection>,
    provider: &str,
    scope: &str,
    path: &Path,
    name: &str,
    config: &Value,
    seen: &mut std::collections::HashSet<String>,
) {
    if !config.is_object() {
        return;
    }
    if provider == "opencode" && name == "timeout" && is_opencode_timeout_settings(config) {
        return;
    }
    if !seen.insert(name.to_string()) {
        return;
    }
    connections.push(McpConnection {
        provider: provider.into(),
        name: name.to_string(),
        scope: scope.into(),
        config_path: path.to_string_lossy().into_owned(),
        transport: transport(config).into(),
        enabled: config.get("enabled").and_then(Value::as_bool) != Some(false)
            && config.get("disabled").and_then(Value::as_bool) != Some(true),
    });
}

fn transport(config: &Value) -> &str {
    config
        .get("type")
        .and_then(Value::as_str)
        .unwrap_or_else(|| {
            if config.get("url").is_some() {
                "http"
            } else {
                "stdio"
            }
        })
}

fn is_server_config_value(value: &Value) -> bool {
    value
        .get("command")
        .is_some_and(|command| command.is_string() || command.is_array())
        || value.get("url").is_some_and(Value::is_string)
        || value.get("type").is_some_and(Value::is_string)
}

pub(super) fn read_json(path: &Path) -> Option<Value> {
    let raw = std::fs::read_to_string(path).ok()?;
    jsonc_parser::parse_to_serde_value(&raw, &Default::default())
        .ok()
        .flatten()
}
