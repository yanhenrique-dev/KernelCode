//! Comment-preserving editor for OpenCode JSON/JSONC configuration files.
//!
//! The file is edited through the `jsonc-parser` AST and re-validated after
//! every insertion, so comments, key order and unknown fields survive. The
//! write itself is locked, atomic and refuses symlinks.

use std::path::Path;

use jsonc_parser::ast::{
    Object as JsoncObject, ObjectProp as JsoncObjectProp, Value as JsoncValue,
};
use jsonc_parser::{parse_to_ast, CollectOptions};
use serde_json::Value;

use crate::error::{AppError, AppResult};

/// Insert the server without reserializing the file: comments, key order and
/// unknown fields survive. OpenCode v2 stores servers under `mcp.servers`, so
/// that is the only layout written here. Flat `mcp.<name>` entries are still
/// read for files created by older versions.
pub(super) fn add_opencode_server(raw: &str, name: &str, server: Value) -> AppResult<String> {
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

pub(super) fn write_json_config(
    path: &Path,
    update: impl FnOnce(&str) -> AppResult<String>,
) -> AppResult<()> {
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
