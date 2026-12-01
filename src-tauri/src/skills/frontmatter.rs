//! Frontmatter reader for `SKILL.md` files.
//!
//! The parser deliberately reads only the fields discovery needs (`name` and
//! `description`) and keeps malformed values readable instead of failing the
//! whole scan.

pub(super) fn parse_frontmatter(text: &str) -> (Option<String>, String) {
    let trimmed = text.trim_start_matches('\u{feff}');
    let Some(rest) = trimmed.strip_prefix("---") else {
        return (None, String::new());
    };
    let rest = rest.strip_prefix('\r').unwrap_or(rest);
    let rest = rest.strip_prefix('\n').unwrap_or(rest);
    let end = rest
        .find("\n---")
        .or_else(|| rest.find("\r\n---"))
        .unwrap_or(rest.len());
    let yaml = &rest[..end];

    let mut name: Option<String> = None;
    let mut description = String::new();
    let mut in_desc = false;
    let mut fold_desc = false;

    for raw in yaml.lines() {
        if in_desc {
            if is_yaml_indent(raw) {
                let piece = raw.trim();
                if piece.is_empty() {
                    continue;
                }
                if !description.is_empty() {
                    description.push(if fold_desc { ' ' } else { '\n' });
                }
                description.push_str(piece);
                continue;
            }
            in_desc = false;
        }

        let line = raw.trim_end();
        if let Some(value) = yaml_value(line, "name") {
            name = Some(unquote(&value));
        } else if let Some(value) = yaml_value(line, "description") {
            let value = value.trim();
            if is_folded_scalar(value) {
                in_desc = true;
                fold_desc = value.starts_with('>');
                description.clear();
            } else {
                description = unquote(value);
            }
        }
    }

    let name = name.filter(|n| !n.trim().is_empty());
    (name, description.trim().to_string())
}

fn yaml_value(line: &str, key: &str) -> Option<String> {
    let line = line.trim_start();
    let prefix = format!("{key}:");
    line.strip_prefix(&prefix)
        .map(|rest| rest.trim().to_string())
}

fn is_folded_scalar(value: &str) -> bool {
    value.starts_with('>') || value.starts_with('|')
}

fn is_yaml_indent(line: &str) -> bool {
    line.starts_with(' ') || line.starts_with('\t')
}

pub(super) fn unquote(value: &str) -> String {
    let value = value.trim();
    let bytes = value.as_bytes();
    if bytes.len() >= 2 {
        let first = bytes[0];
        let last = bytes[bytes.len() - 1];
        if first == b'"' && last == b'"' {
            return unescape_double_quoted(&value[1..value.len() - 1]);
        }
        if first == b'\'' && last == b'\'' {
            // YAML escapes an apostrophe inside a single-quoted scalar by
            // doubling it, not with a backslash.
            return value[1..value.len() - 1].replace("''", "'");
        }
    }
    value.to_string()
}

/// Decode the escapes YAML allows in a double-quoted scalar. Unknown escapes
/// stay literal so a malformed description is still readable.
fn unescape_double_quoted(value: &str) -> String {
    let chars: Vec<char> = value.chars().collect();
    let mut out = String::with_capacity(value.len());
    let mut index = 0;
    while index < chars.len() {
        if chars[index] != '\\' {
            out.push(chars[index]);
            index += 1;
            continue;
        }
        let Some(&escape) = chars.get(index + 1) else {
            out.push('\\');
            break;
        };
        let (decoded, consumed) = match escape {
            '"' => (Some('"'), 2),
            '\\' => (Some('\\'), 2),
            '/' => (Some('/'), 2),
            'n' => (Some('\n'), 2),
            'r' => (Some('\r'), 2),
            't' => (Some('\t'), 2),
            'b' => (Some('\u{0008}'), 2),
            'f' => (Some('\u{000c}'), 2),
            '0' => (Some('\0'), 2),
            'x' => (decode_yaml_hex(&chars, index + 2, 2), 4),
            'u' => (decode_yaml_hex(&chars, index + 2, 4), 6),
            'U' => (decode_yaml_hex(&chars, index + 2, 8), 10),
            _ => (None, 1),
        };
        if let Some(decoded) = decoded {
            out.push(decoded);
            index += consumed;
        } else {
            out.push('\\');
            index += 1;
        }
    }
    out
}

fn decode_yaml_hex(chars: &[char], start: usize, digits: usize) -> Option<char> {
    let end = start.checked_add(digits)?;
    let mut value = 0u32;
    for ch in chars.get(start..end)? {
        value = value.checked_mul(16)?.checked_add(ch.to_digit(16)?)?;
    }
    char::from_u32(value)
}
