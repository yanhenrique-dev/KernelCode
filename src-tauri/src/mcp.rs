use std::path::{Path, PathBuf};

use jsonc_parser::ast::{
    Object as JsoncObject, ObjectProp as JsoncObjectProp, Value as JsoncValue,
};
use jsonc_parser::{parse_to_ast, CollectOptions};
use serde::Serialize;
use serde_json::Value;

use crate::dirs_home;
use crate::error::{AppError, AppResult};
use crate::fs::expand_home;
use crate::opencode_paths;

fn server_from_json(name: &str, config: &str) -> AppResult<(String, Value)> {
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

#[tauri::command]
pub async fn mcp_add(
    cwd: String,
    provider: String,
    scope: String,
    name: String,
    config: String,
) -> AppResult<()> {
    if provider != "opencode" {
        return Err("Unsupported MCP provider".into());
    }
    let (name, server) = server_from_json(&name, &config)?;
    tauri::async_runtime::spawn_blocking(move || {
        let project = expand_home(&cwd);
        if !project.is_dir() {
            return Err("Project directory does not exist".into());
        }
        if !matches!(scope.as_str(), "user" | "project") {
            return Err("Invalid OpenCode MCP scope".into());
        }
        let override_path = std::env::var_os("OPENCODE_CONFIG").map(PathBuf::from);
        let path = opencode_config_path(&project, &scope, override_path.as_deref());
        write_opencode_server(&path, &name, server)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn opencode_config_path(project: &Path, scope: &str, override_path: Option<&Path>) -> PathBuf {
    if let Some(path) = override_path.filter(|_| scope == "user") {
        return path.to_path_buf();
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
    candidates
        .iter()
        .map(|name| directory.join(name))
        .find(|path| path.exists())
        .unwrap_or_else(|| directory.join("opencode.json"))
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

fn is_opencode_timeout_settings(value: &Value) -> bool {
    value.as_object().is_some_and(|timeouts| {
        timeouts.iter().all(|(key, value)| {
            matches!(key.as_str(), "startup" | "catalog" | "execution")
                && value
                    .as_f64()
                    .is_some_and(|milliseconds| milliseconds > 0.0 && milliseconds.fract() == 0.0)
        })
    })
}

fn write_opencode_server(path: &Path, name: &str, server: Value) -> AppResult<()> {
    let server = normalize_opencode_server(server)?;
    write_json_config(path, |raw| add_opencode_server(raw, name, server))
}

/// Insert the server without reserializing the file: comments, key order and
/// unknown fields survive. OpenCode v2 stores servers under `mcp.servers`, so
/// that is the only layout written here. Flat `mcp.<name>` entries are still
/// read for files created by older versions.
fn add_opencode_server(raw: &str, name: &str, server: Value) -> AppResult<String> {
    let root = parse_config_ast(raw)?;
    let unit = indent_unit(raw, &root);
    add_nested_server(raw, &root, name, server, &unit)
}

fn add_nested_server(
    raw: &str,
    root: &JsoncObject<'_>,
    name: &str,
    server: Value,
    unit: &str,
) -> AppResult<String> {
    let Some(mcp_property) = object_property(root, "mcp") else {
        let child = child_indent(raw, root, unit);
        let property = format!(
            "\"mcp\": {}",
            indent_json(&serde_json::json!({ "servers": { name: server } }), &child)
        );
        let updated = insert_object_property(raw, root, &property, unit)?;
        validate_config(&updated)?;
        return Ok(updated);
    };
    let JsoncValue::Object(mcp) = &mcp_property.value else {
        return Err("Existing mcp must be an object".into());
    };

    let Some(servers_property) = object_property(mcp, "servers") else {
        reject_flat_duplicate(mcp, name)?;
        let child = child_indent(raw, mcp, unit);
        let property = format!(
            "\"servers\": {}",
            indent_json(&serde_json::json!({ name: server }), &child)
        );
        let updated = insert_object_property(raw, mcp, &property, unit)?;
        validate_config(&updated)?;
        return Ok(updated);
    };
    let JsoncValue::Object(servers) = &servers_property.value else {
        return Err("Existing mcp.servers must be an object".into());
    };
    if object_property(servers, name).is_some() {
        return Err(format!("{name} is already configured in this file").into());
    }
    reject_flat_duplicate(mcp, name)?;

    let child = child_indent(raw, servers, unit);
    let property = format!(
        "{}: {}",
        serde_json::to_string(name).map_err(|error| error.to_string())?,
        indent_json(&server, &child)
    );
    let updated = insert_object_property(raw, servers, &property, unit)?;
    validate_config(&updated)?;
    Ok(updated)
}

/// In a mixed file a flat entry can collide with the nested one. `servers`
/// and `timeout` are configuration keys at the mcp level in the nested
/// layout, so they only collide when their value is itself a server config.
fn reject_flat_duplicate(mcp: &JsoncObject<'_>, name: &str) -> AppResult<()> {
    if let Some(existing) = object_property(mcp, name).and_then(nested_object) {
        let metadata = name == "servers" || (name == "timeout" && !ast_is_server_config(existing));
        if !metadata {
            return Err(format!("{name} is already configured in this file").into());
        }
    }
    Ok(())
}

fn parse_config_ast(raw: &str) -> AppResult<JsoncObject<'_>> {
    let parsed = parse_to_ast(raw, &CollectOptions::default(), &Default::default())
        .map_err(|error| format!("Existing config is invalid JSON: {error}"))?;
    match parsed.value {
        Some(JsoncValue::Object(root)) => Ok(root),
        Some(_) => Err("Existing config must be a JSON object".into()),
        None => Err("Existing config is empty".into()),
    }
}

fn validate_config(raw: &str) -> AppResult<()> {
    parse_to_ast(raw, &CollectOptions::default(), &Default::default())
        .map(|_| ())
        .map_err(|error| AppError::from(format!("Refusing to write invalid config: {error}")))
}

fn object_property<'a, 'b>(
    object: &'b JsoncObject<'a>,
    name: &str,
) -> Option<&'b JsoncObjectProp<'a>> {
    object
        .properties
        .iter()
        .find(|property| property.name.as_str() == name)
}

fn nested_object<'a, 'b>(property: &'b JsoncObjectProp<'a>) -> Option<&'b JsoncObject<'a>> {
    match &property.value {
        JsoncValue::Object(object) => Some(object),
        _ => None,
    }
}

/// A flat map can contain a server named "servers"; its value looks like a
/// server config, not like a map of servers.
fn ast_is_server_config(object: &JsoncObject<'_>) -> bool {
    object
        .properties
        .iter()
        .any(|property| match property.name.as_str() {
            "command" => matches!(
                property.value,
                JsoncValue::StringLit(_) | JsoncValue::Array(_)
            ),
            "url" | "type" => matches!(property.value, JsoncValue::StringLit(_)),
            _ => false,
        })
}

fn line_leading_whitespace(raw: &str, position: usize) -> &str {
    let start = raw[..position]
        .rfind('\n')
        .map(|index| index + 1)
        .unwrap_or(0);
    let line = &raw[start..];
    let end = line
        .find(|character: char| character != ' ' && character != '\t')
        .unwrap_or(line.len());
    &line[..end]
}

fn indent_unit(raw: &str, root: &JsoncObject<'_>) -> String {
    let root_indent = line_leading_whitespace(raw, root.range.start);
    if let Some(first) = root.properties.first() {
        let child = line_leading_whitespace(raw, first.range.start);
        if child.len() > root_indent.len() && child.starts_with(root_indent) {
            return child[root_indent.len()..].to_string();
        }
    }
    for line in raw.lines() {
        if line.starts_with('\t') {
            return "\t".into();
        }
        if line.starts_with("    ") {
            return "    ".into();
        }
        if line.starts_with("  ") {
            return "  ".into();
        }
    }
    "  ".into()
}

fn child_indent(raw: &str, object: &JsoncObject<'_>, unit: &str) -> String {
    let object_indent = line_leading_whitespace(raw, object.range.start);
    if let Some(first) = object.properties.first() {
        let child = line_leading_whitespace(raw, first.range.start);
        if child.len() > object_indent.len() && child.starts_with(object_indent) {
            return child.to_string();
        }
    }
    format!("{object_indent}{unit}")
}

fn has_comma(raw: &str, from: usize, to: usize) -> bool {
    let bytes = raw.as_bytes();
    let mut index = from;
    while index < to {
        match bytes[index] {
            b',' => return true,
            b'/' if bytes.get(index + 1) == Some(&b'/') => {
                index += 2;
                while index < to && bytes[index] != b'\n' {
                    index += 1;
                }
            }
            b'/' if bytes.get(index + 1) == Some(&b'*') => {
                index += 2;
                while index + 1 < to && !(bytes[index] == b'*' && bytes[index + 1] == b'/') {
                    index += 1;
                }
                index = (index + 2).min(to);
            }
            _ => index += 1,
        }
    }
    false
}

fn indent_json(value: &Value, indent: &str) -> String {
    let pretty = serde_json::to_string_pretty(value).unwrap_or_default();
    let mut out = String::with_capacity(pretty.len() + indent.len() * 8);
    for (index, line) in pretty.lines().enumerate() {
        if index > 0 {
            out.push('\n');
            out.push_str(indent);
        }
        out.push_str(line);
    }
    out
}

fn insert_object_property(
    raw: &str,
    object: &JsoncObject<'_>,
    property: &str,
    unit: &str,
) -> AppResult<String> {
    let close = object
        .range
        .end
        .checked_sub(1)
        .ok_or("Invalid config range")?;
    if raw.as_bytes().get(close) != Some(&b'}') {
        return Err("Existing config is invalid JSON".into());
    }
    let object_indent = line_leading_whitespace(raw, object.range.start);
    let child = child_indent(raw, object, unit);
    let comma = object
        .properties
        .last()
        .filter(|last| !has_comma(raw, last.range.end, close))
        .map(|_| ",")
        .unwrap_or("");
    let mut out = String::with_capacity(raw.len() + property.len() + child.len() + 8);
    out.push_str(&raw[..close]);
    out.push_str(comma);
    out.push('\n');
    out.push_str(&child);
    out.push_str(property);
    out.push('\n');
    out.push_str(object_indent);
    out.push_str(&raw[close..]);
    Ok(out)
}

fn write_json_config(path: &Path, update: impl FnOnce(&str) -> AppResult<String>) -> AppResult<()> {
    if std::fs::symlink_metadata(path)
        .map(|metadata| metadata.file_type().is_symlink())
        .unwrap_or(false)
    {
        return Err(AppError::from(format!(
            "Refusing to write a symlinked config: {}",
            path.display()
        )));
    }
    let parent = path.parent().ok_or("Invalid config path")?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let lock_path = parent.join(format!(
        ".{}.lock",
        path.file_name()
            .and_then(|part| part.to_str())
            .unwrap_or("mcp")
    ));
    let lock = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(lock_path)
        .map_err(|e| e.to_string())?;
    lock.lock().map_err(|e| e.to_string())?;
    let existing = if path.exists() {
        std::fs::read_to_string(path).map_err(|e| e.to_string())?
    } else {
        String::new()
    };
    let source = if existing.trim().is_empty() {
        "{}"
    } else {
        existing.as_str()
    };
    let updated = update(source)?;
    // A reconciliation that changes nothing must not touch the file (or its
    // mtime). This keeps boot-time upserts and removals quiet.
    if updated == source {
        return Ok(());
    }
    let encoded = updated.into_bytes();
    let temporary = parent.join(format!(
        ".{}.{}.tmp",
        path.file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("mcp"),
        uuid::Uuid::new_v4()
    ));
    let result = (|| -> std::io::Result<()> {
        use std::io::Write;
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&temporary)?;
        file.write_all(&encoded)?;
        file.sync_all()?;
        std::fs::rename(&temporary, path)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    result.map_err(|e| AppError::from(e.to_string()))
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpConnection {
    provider: String,
    name: String,
    scope: String,
    config_path: String,
    transport: String,
    enabled: bool,
}

#[tauri::command]
pub async fn mcp_discover(cwd: String) -> AppResult<Vec<McpConnection>> {
    tauri::async_runtime::spawn_blocking(move || {
        let home = dirs_home().ok_or("Home directory not found")?;
        let project = expand_home(&cwd);
        let opencode_config = std::env::var_os("OPENCODE_CONFIG").map(PathBuf::from);
        Ok(discover(
            Path::new(&home),
            &project,
            opencode_config.as_deref(),
            None,
        ))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn discover(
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

fn add_json_servers(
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

fn read_json(path: &Path) -> Option<Value> {
    let raw = std::fs::read_to_string(path).ok()?;
    jsonc_parser::parse_to_serde_value(&raw, &Default::default())
        .ok()
        .flatten()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_single_server_from_standard_json() {
        let (name, server) = server_from_json(
            "",
            r#"{"mcpServers":{"docs":{"command":"npx","args":["server"]}}}"#,
        )
        .unwrap();
        assert_eq!(name, "docs");
        assert_eq!(server["command"], "npx");
        assert!(server_from_json(
            "",
            r#"{"mcpServers":{"one":{"command":"npx"},"two":{"command":"node"}}}"#
        )
        .is_err());
        assert!(
            server_from_json("different", r#"{"mcpServers":{"docs":{"command":"npx"}}}"#).is_err()
        );
    }

    #[test]
    fn accepts_opencode_names_and_command_arrays() {
        let (name, server) = server_from_json(
            "docs server",
            r#"{"type":"local","command":["npx","-y","server"]}"#,
        )
        .unwrap();
        assert_eq!(name, "docs server");
        assert_eq!(server["command"], "npx");
        assert_eq!(server["args"], serde_json::json!(["-y", "server"]));
        assert!(server_from_json("", r#"{}"#).is_err());
        assert!(server_from_json("docs", r#"{"command":[]}"#).is_err());
    }

    fn parse_written(path: &Path) -> Value {
        jsonc_parser::parse_to_serde_value(
            &std::fs::read_to_string(path).unwrap(),
            &Default::default(),
        )
        .unwrap()
        .unwrap()
    }

    #[test]
    fn writes_nested_mcp_and_preserves_jsonc_comments_and_order() {
        let root = std::env::temp_dir().join(format!(
            "kernelcode-opencode-comments-{}",
            uuid::Uuid::new_v4()
        ));
        let path = root.join("opencode.jsonc");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(
            &path,
            "{\n  // keep this setting\n  \"theme\": \"dark\",\n  \"mcp\": {\n    \"existing\": {\"type\": \"remote\", \"url\": \"https://example.com\"},\n  },\n  \"unknown\": {\"keep\": true},\n}\n",
        )
        .unwrap();
        let (_, server) = server_from_json(
            "docs",
            r#"{"type":"local","command":["npx","-y","docs"],"environment":{"TOKEN":"{env:DOCS_TOKEN}"},"enabled":true}"#,
        ).unwrap();

        write_opencode_server(&path, "docs", server).unwrap();

        let updated = std::fs::read_to_string(&path).unwrap();
        assert!(updated.contains("// keep this setting"));
        let theme = updated.find("\"theme\"").unwrap();
        let mcp = updated.find("\"mcp\"").unwrap();
        let unknown = updated.find("\"unknown\"").unwrap();
        assert!(theme < mcp && mcp < unknown);

        let config = parse_written(&path);
        assert_eq!(config["theme"], "dark");
        // The existing flat entry is left alone; the new server goes into the
        // v2 nested layout.
        assert_eq!(config["mcp"]["existing"]["url"], "https://example.com");
        assert_eq!(
            config["mcp"]["servers"]["docs"]["command"],
            serde_json::json!(["npx", "-y", "docs"])
        );
        assert_eq!(
            config["mcp"]["servers"]["docs"]["environment"]["TOKEN"],
            "{env:DOCS_TOKEN}"
        );
        assert_eq!(config["mcp"]["servers"]["docs"]["disabled"], false);
        assert!(config["mcp"]["servers"]["docs"].get("enabled").is_none());
        assert!(
            write_opencode_server(&path, "docs", serde_json::json!({"command":"npx"})).is_err()
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn writes_opencode_two_config_and_normalizes_standard_env() {
        let root =
            std::env::temp_dir().join(format!("kernelcode-opencode-two-{}", uuid::Uuid::new_v4()));
        let path = root.join("opencode.json");
        let (_, server) = server_from_json(
            "docs",
            r#"{"mcpServers":{"docs":{"command":"npx","args":["docs"],"env":{"TOKEN":"{env:DOCS_TOKEN}"},"enabled":false}}}"#,
        ).unwrap();
        write_opencode_server(&path, "docs", server).unwrap();
        let config = parse_written(&path);
        assert_eq!(
            config["mcp"]["servers"]["docs"]["command"],
            serde_json::json!(["npx", "docs"])
        );
        assert_eq!(
            config["mcp"]["servers"]["docs"]["environment"]["TOKEN"],
            "{env:DOCS_TOKEN}"
        );
        assert_eq!(config["mcp"]["servers"]["docs"]["disabled"], true);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn adds_mcp_without_touching_other_keys_or_comments() {
        let root =
            std::env::temp_dir().join(format!("kernelcode-mcp-root-{}", uuid::Uuid::new_v4()));
        let path = root.join("opencode.jsonc");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(
            &path,
            "{\n  // provider settings stay put\n  \"theme\": \"dark\",\n  \"unknown\": {\"keep\": 1},\n}\n",
        )
        .unwrap();
        write_opencode_server(&path, "docs", serde_json::json!({"command":"npx"})).unwrap();
        let updated = std::fs::read_to_string(&path).unwrap();
        assert!(updated.contains("// provider settings stay put"));
        assert_eq!(
            parse_written(&path),
            serde_json::json!({
                "theme": "dark",
                "unknown": {"keep": 1},
                "mcp": {"servers": {"docs": {"type": "local", "command": ["npx"]}}}
            })
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn adds_opencode_two_server_without_changing_existing_timeouts_or_servers() {
        let root = std::env::temp_dir().join(format!(
            "kernelcode-opencode-timeout-{}",
            uuid::Uuid::new_v4()
        ));
        let path = root.join("opencode.json");
        std::fs::create_dir_all(&root).unwrap();
        let original = serde_json::json!({
            "mcp": {
                "timeout": {"startup": 45000, "catalog": 30000, "execution": 600000},
                "servers": {
                    "existing": {"type": "local", "command": ["node", "server.js"]}
                }
            }
        });
        std::fs::write(&path, serde_json::to_vec(&original).unwrap()).unwrap();

        write_opencode_server(
            &path,
            "docs",
            serde_json::json!({"url": "https://example.com/mcp"}),
        )
        .unwrap();
        let config = parse_written(&path);

        assert_eq!(config["mcp"]["timeout"], original["mcp"]["timeout"]);
        assert_eq!(
            config["mcp"]["servers"]["existing"],
            original["mcp"]["servers"]["existing"]
        );
        assert_eq!(
            config["mcp"]["servers"]["docs"],
            serde_json::json!({"type": "remote", "url": "https://example.com/mcp"})
        );
        assert!(config["mcp"]["docs"].is_null());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn adds_opencode_two_server_with_timeouts_and_no_existing_servers_map() {
        for timeout in [
            serde_json::json!({"startup": 45000, "catalog": 30000, "execution": 600000}),
            serde_json::json!({"catalog": 30000.0}),
            serde_json::json!({}),
        ] {
            let root = std::env::temp_dir().join(format!(
                "kernelcode-opencode-timeout-only-{}",
                uuid::Uuid::new_v4()
            ));
            let path = root.join("opencode.json");
            std::fs::create_dir_all(&root).unwrap();
            std::fs::write(
                &path,
                serde_json::to_vec(&serde_json::json!({"mcp": {"timeout": timeout}})).unwrap(),
            )
            .unwrap();

            write_opencode_server(
                &path,
                "docs",
                serde_json::json!({"url": "https://example.com/mcp"}),
            )
            .unwrap();
            let config = parse_written(&path);

            assert_eq!(config["mcp"]["timeout"], timeout);
            // A missing mcp.servers map is created for the new server.
            assert_eq!(
                config["mcp"]["servers"]["docs"],
                serde_json::json!({"type": "remote", "url": "https://example.com/mcp"})
            );
            std::fs::remove_dir_all(root).unwrap();
        }
    }

    #[test]
    fn mixed_layout_inserts_into_nested_servers_and_keeps_flat_entries() {
        let root =
            std::env::temp_dir().join(format!("kernelcode-mcp-mixed-{}", uuid::Uuid::new_v4()));
        let path = root.join("opencode.json");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(
            &path,
            r#"{"mcp":{"flat":{"type":"local","command":["node","flat.js"]},"servers":{"nested":{"type":"local","command":["node","nested.js"]}}}}"#,
        )
        .unwrap();

        write_opencode_server(&path, "docs", serde_json::json!({"command":"npx"})).unwrap();
        let config = parse_written(&path);

        assert_eq!(
            config["mcp"]["flat"]["command"],
            serde_json::json!(["node", "flat.js"])
        );
        assert_eq!(
            config["mcp"]["servers"]["nested"]["command"],
            serde_json::json!(["node", "nested.js"])
        );
        assert_eq!(
            config["mcp"]["servers"]["docs"]["command"],
            serde_json::json!(["npx"])
        );
        assert!(config["mcp"]["docs"].is_null());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn allows_reserved_names_when_writing_nested_layout() {
        let root =
            std::env::temp_dir().join(format!("kernelcode-mcp-names-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();

        let flat = root.join("flat.json");
        std::fs::write(
            &flat,
            r#"{"mcp":{"existing":{"type":"local","command":["node"]}}}"#,
        )
        .unwrap();
        for name in ["servers", "timeout"] {
            write_opencode_server(&flat, name, serde_json::json!({"command":"npx"})).unwrap();
        }
        let config = parse_written(&flat);
        assert_eq!(
            config["mcp"]["servers"]["servers"]["command"],
            serde_json::json!(["npx"])
        );
        assert_eq!(
            config["mcp"]["servers"]["timeout"]["command"],
            serde_json::json!(["npx"])
        );

        let nested = root.join("nested.json");
        std::fs::write(&nested, r#"{"mcp":{"servers":{}}}"#).unwrap();
        for name in ["servers", "timeout"] {
            write_opencode_server(&nested, name, serde_json::json!({"command":"npx"})).unwrap();
        }
        let config = parse_written(&nested);
        assert_eq!(
            config["mcp"]["servers"]["servers"]["command"],
            serde_json::json!(["npx"])
        );
        assert_eq!(
            config["mcp"]["servers"]["timeout"]["command"],
            serde_json::json!(["npx"])
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn rejects_duplicate_names_in_mixed_layouts() {
        let root =
            std::env::temp_dir().join(format!("kernelcode-mcp-dupe-{}", uuid::Uuid::new_v4()));
        let path = root.join("opencode.json");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(
            &path,
            r#"{"mcp":{"dup":{"type":"local","command":["node"]},"servers":{"dup":{"type":"local","command":["node"]}}}}"#,
        )
        .unwrap();
        assert!(write_opencode_server(&path, "dup", serde_json::json!({"command":"npx"})).is_err());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn chooses_existing_opencode_jsonc_and_custom_user_config() {
        let root =
            std::env::temp_dir().join(format!("kernelcode-opencode-path-{}", uuid::Uuid::new_v4()));
        let project = root.join("project");
        std::fs::create_dir_all(&project).unwrap();
        std::fs::write(project.join("opencode.jsonc"), "{}").unwrap();
        assert_eq!(
            opencode_config_path(&project, "project", None),
            project.join("opencode.jsonc")
        );
        std::fs::remove_file(project.join("opencode.jsonc")).unwrap();
        std::fs::create_dir_all(project.join(".opencode")).unwrap();
        std::fs::write(project.join(".opencode/opencode.jsonc"), "{}").unwrap();
        assert_eq!(
            opencode_config_path(&project, "project", None),
            project.join(".opencode/opencode.jsonc")
        );
        let custom = root.join("custom.jsonc");
        assert_eq!(
            opencode_config_path(&project, "user", Some(&custom)),
            custom
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn concurrent_additions_keep_every_server() {
        let root =
            std::env::temp_dir().join(format!("kernelcode-mcp-lock-{}", uuid::Uuid::new_v4()));
        let path = root.join("opencode.json");
        std::thread::scope(|scope| {
            for index in 0..8 {
                let path = path.clone();
                scope.spawn(move || {
                    write_opencode_server(
                        &path,
                        &format!("server-{index}"),
                        serde_json::json!({"command":"npx"}),
                    )
                    .unwrap();
                });
            }
        });
        let value = parse_written(&path);
        assert_eq!(value["mcp"]["servers"].as_object().unwrap().len(), 8);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn replacing_config_restricts_permissions() {
        use std::os::unix::fs::PermissionsExt;

        let root =
            std::env::temp_dir().join(format!("kernelcode-mcp-mode-{}", uuid::Uuid::new_v4()));
        let path = root.join("opencode.json");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(&path, r#"{"mcp":{}}"#).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        write_opencode_server(&path, "new", serde_json::json!({"command":"npx"})).unwrap();
        assert_eq!(
            std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn writes_server_without_discarding_other_configuration() {
        let root =
            std::env::temp_dir().join(format!("kernelcode-mcp-write-{}", uuid::Uuid::new_v4()));
        let path = root.join("opencode.json");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(
            &path,
            r#"{"theme":"dark","mcp":{"servers":{"existing":{"type":"local","command":"node"}}}}"#,
        )
        .unwrap();
        write_opencode_server(&path, "new", serde_json::json!({"command":"npx"})).unwrap();
        let value = parse_written(&path);
        assert_eq!(value["theme"], "dark");
        assert_eq!(value["mcp"]["servers"]["existing"]["command"], "node");
        assert_eq!(
            value["mcp"]["servers"]["new"]["command"],
            serde_json::json!(["npx"])
        );
        assert!(write_opencode_server(&path, "new", serde_json::json!({"command":"npx"})).is_err());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn read_json_accepts_jsonc_comments_and_trailing_commas() {
        let root =
            std::env::temp_dir().join(format!("kernelcode-mcp-read-{}", uuid::Uuid::new_v4()));
        let path = root.join("opencode.jsonc");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(
            &path,
            "{\n  // URL must survive the comment stripper\n  \"mcp\": {\"servers\": {\"docs\": {\"url\": \"https://example.com/mcp\",},},},\n}\n",
        )
        .unwrap();
        let value = read_json(&path).unwrap();
        assert_eq!(
            value["mcp"]["servers"]["docs"]["url"],
            "https://example.com/mcp"
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn discovers_provider_configs_without_exposing_credentials() {
        let root = std::env::temp_dir().join(format!("kernelcode-mcp-{}", uuid::Uuid::new_v4()));
        let home = root.join("home");
        let project = root.join("project");
        std::fs::create_dir_all(&project).unwrap();
        // Stop the ancestor walk inside the fixture so real user configs (which
        // live in ancestors of the temp dir on a dev machine) are never read.
        std::fs::create_dir_all(root.join(".git")).unwrap();
        // The helper resolves user config from OPENCODE_CONFIG_DIR.
        std::fs::create_dir_all(&home).unwrap();
        std::fs::write(
            home.join("opencode.jsonc"),
            r#"{"mcp": {"servers": {"four": {"type": "remote", "url": "https://example.com", "headers": {"Authorization": "secret"}},},},}"#,
        )
        .unwrap();
        let found = discover(&home, &project, None, Some(&home));
        let names: Vec<_> = found
            .iter()
            .map(|entry| (entry.provider.as_str(), entry.name.as_str()))
            .collect();
        assert_eq!(names, [("opencode", "four")]);
        assert!(!serde_json::to_string(&found).unwrap().contains("secret"));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn discovery_preserves_disabled_servers_across_opencode_versions() {
        for servers in [
            serde_json::json!({
                "off": {"type":"local", "command":["node"], "enabled":false},
                "on": {"type":"local", "command":["node"]}
            }),
            serde_json::json!({"servers": {
                "off": {"type":"local", "command":["node"], "disabled":true},
                "on": {"type":"local", "command":["node"], "disabled":false}
            }}),
        ] {
            let mut found = Vec::new();
            add_json_servers(
                &mut found,
                "opencode",
                "project",
                Path::new("opencode.json"),
                Some(&servers),
            );
            assert_eq!(found.len(), 2);
            assert!(
                !found
                    .iter()
                    .find(|server| server.name == "off")
                    .unwrap()
                    .enabled
            );
            assert!(
                found
                    .iter()
                    .find(|server| server.name == "on")
                    .unwrap()
                    .enabled
            );
        }
    }

    #[test]
    fn discovery_does_not_treat_opencode_timeouts_as_servers() {
        for timeouts in [
            serde_json::json!({}),
            serde_json::json!({"startup":45000}),
            serde_json::json!({"startup":45000,"catalog":60000,"execution":60000}),
        ] {
            let mut found = Vec::new();
            add_json_servers(
                &mut found,
                "opencode",
                "project",
                Path::new("opencode.json"),
                Some(&serde_json::json!({"timeout":timeouts})),
            );
            assert!(found.is_empty());
        }
        let mut found = Vec::new();
        add_json_servers(
            &mut found,
            "opencode",
            "project",
            Path::new("opencode.json"),
            Some(&serde_json::json!({"timeout":{"type":"local","command":["node"]}})),
        );
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "timeout");
    }

    #[test]
    fn discovery_keeps_flat_servers_named_servers_and_timeout() {
        let mut found = Vec::new();
        add_json_servers(
            &mut found,
            "opencode",
            "project",
            Path::new("opencode.json"),
            Some(&serde_json::json!({
                "servers": {"type": "local", "command": ["node"]},
                "timeout": {"type": "local", "command": ["node"]},
            })),
        );
        assert_eq!(found.len(), 2);
        assert!(found.iter().any(|server| server.name == "servers"));
        assert!(found.iter().any(|server| server.name == "timeout"));
    }

    #[test]
    fn does_not_duplicate_home_configs_or_hide_a_server_named_servers() {
        let root = std::env::temp_dir().join(format!("kernelcode-mcp-{}", uuid::Uuid::new_v4()));
        let home = root.join("home");
        let project = root.join("work/notes");
        std::fs::create_dir_all(&project).unwrap();
        // The helper resolves user config from OPENCODE_CONFIG_DIR.
        std::fs::create_dir_all(&home).unwrap();
        std::fs::write(
            home.join("opencode.json"),
            r#"{"mcp":{"servers":{"servers":{"type":"local","command":"npx"},"docs":{"type":"local","command":"node"}}}}"#,
        )
        .unwrap();
        let found = discover(&home, &project, None, Some(&home));
        assert_eq!(found.len(), 2);
        assert!(found.iter().all(|server| server.scope == "user"));
        assert!(found.iter().any(|server| server.name == "servers"));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn refuses_to_write_through_a_symlinked_config() {
        let root = std::env::temp_dir().join(format!("kernelcode-mcp-{}", uuid::Uuid::new_v4()));
        let target = root.join("real.json");
        let link = root.join("opencode.json");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(&target, "{}").unwrap();
        std::os::unix::fs::symlink(&target, &link).unwrap();
        let error = write_opencode_server(
            &link,
            "browser",
            serde_json::json!({"type": "local", "command": ["/opt/browser", "mcp"]}),
        )
        .unwrap_err();
        assert!(error.to_string().contains("symlinked config"));
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "{}");
        std::fs::remove_dir_all(root).unwrap();
    }
}
