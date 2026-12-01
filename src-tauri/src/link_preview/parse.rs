//! URL validation and HTML/Open Graph parsing for link previews.

use url::Url;

use crate::error::AppResult;

use super::http::{is_http_url, validate_public_target};

pub(super) fn parse_public_url(raw: &str) -> AppResult<Url> {
    let value = raw.trim();
    if value.is_empty() || value.len() > 8192 {
        return Err("Link preview URL is invalid".into());
    }
    let url = Url::parse(value).map_err(|_| "Link preview URL is invalid".to_string())?;
    if !is_http_url(&url)
        || !url.username().is_empty()
        || url.password().is_some()
        || url.host_str().is_none()
    {
        return Err("Link preview URL is invalid".into());
    }
    validate_public_target(&url)?;
    Ok(url)
}

pub(super) fn is_html(content_type: &Option<String>) -> bool {
    content_type.as_deref().is_none_or(|value| {
        let mime = value.split(';').next().unwrap_or("").trim();
        mime.eq_ignore_ascii_case("text/html") || mime.eq_ignore_ascii_case("application/xhtml+xml")
    })
}

pub(super) fn image_mime(content_type: Option<&str>, bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some("image/png");
    }
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        return Some("image/jpeg");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some("image/gif");
    }
    if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.starts_with(&[0, 0, 1, 0]) {
        return Some("image/x-icon");
    }
    // SVG has no fixed magic: treat the XML prolog and the root tag as one,
    // and let a served content type carry the rest. The webview renders it
    // through the img data: allowance in the CSP.
    if bytes.starts_with(b"<svg") || bytes.starts_with(b"<?xml") {
        return Some("image/svg+xml");
    }
    match content_type
        .and_then(|value| value.split(';').next())
        .map(str::trim)
        .map(str::to_ascii_lowercase)
        .as_deref()
    {
        Some("image/vnd.microsoft.icon") | Some("image/x-icon") => Some("image/x-icon"),
        Some("image/svg+xml") => Some("image/svg+xml"),
        _ => None,
    }
}

pub(super) fn document_title(html: &str) -> Option<String> {
    for key in ["og:title", "twitter:title"] {
        for tag in opening_tags(html, "meta") {
            let marker = attribute(tag, "property").or_else(|| attribute(tag, "name"));
            if marker
                .as_deref()
                .is_some_and(|value| value.eq_ignore_ascii_case(key))
            {
                if let Some(value) = attribute(tag, "content").and_then(clean_text) {
                    return Some(value);
                }
            }
        }
    }

    let lower = html.to_ascii_lowercase();
    let start = lower.find("<title")?;
    let opening_end = tag_end(html, start)?;
    let close = lower[opening_end + 1..].find("</title>")? + opening_end + 1;
    clean_text(html[opening_end + 1..close].to_string())
}

pub(super) fn document_icon_href(html: &str) -> Option<String> {
    opening_tags(html, "link").into_iter().find_map(|tag| {
        let rel = attribute(tag, "rel")?;
        if !rel
            .split_ascii_whitespace()
            .any(|part| part.eq_ignore_ascii_case("icon"))
        {
            return None;
        }
        attribute(tag, "href").filter(|href| !href.trim().is_empty())
    })
}

fn opening_tags<'a>(html: &'a str, name: &str) -> Vec<&'a str> {
    let lower = html.to_ascii_lowercase();
    let needle = format!("<{name}");
    let mut tags = Vec::new();
    let mut offset = 0;
    while let Some(relative) = lower[offset..].find(&needle) {
        let start = offset + relative;
        let after = start + needle.len();
        let boundary = lower.as_bytes().get(after).copied();
        if boundary.is_some_and(|byte| byte.is_ascii_whitespace() || byte == b'/' || byte == b'>') {
            if let Some(end) = tag_end(html, start) {
                tags.push(&html[start..=end]);
                offset = end + 1;
                continue;
            }
        }
        offset = after;
    }
    tags
}

fn tag_end(html: &str, start: usize) -> Option<usize> {
    let mut quote = None;
    for (relative, byte) in html.as_bytes()[start..].iter().copied().enumerate() {
        match (quote, byte) {
            (Some(expected), value) if value == expected => quote = None,
            (None, b'\'' | b'"') => quote = Some(byte),
            (None, b'>') => return Some(start + relative),
            _ => {}
        }
    }
    None
}

fn attribute(tag: &str, wanted: &str) -> Option<String> {
    let bytes = tag.as_bytes();
    let mut cursor = 1;
    while cursor < bytes.len() && is_attribute_name_byte(bytes[cursor]) {
        cursor += 1;
    }
    while cursor < bytes.len() {
        while cursor < bytes.len() && (bytes[cursor].is_ascii_whitespace() || bytes[cursor] == b'/')
        {
            cursor += 1;
        }
        let name_start = cursor;
        while cursor < bytes.len() && is_attribute_name_byte(bytes[cursor]) {
            cursor += 1;
        }
        if cursor == name_start {
            cursor += 1;
            continue;
        }
        let name = &tag[name_start..cursor];
        while cursor < bytes.len() && bytes[cursor].is_ascii_whitespace() {
            cursor += 1;
        }
        if bytes.get(cursor) != Some(&b'=') {
            continue;
        }
        cursor += 1;
        while cursor < bytes.len() && bytes[cursor].is_ascii_whitespace() {
            cursor += 1;
        }
        let (value_start, value_end) = match bytes.get(cursor).copied() {
            Some(quote @ (b'\'' | b'"')) => {
                cursor += 1;
                let start = cursor;
                while cursor < bytes.len() && bytes[cursor] != quote {
                    cursor += 1;
                }
                (start, cursor)
            }
            Some(_) => {
                let start = cursor;
                while cursor < bytes.len()
                    && !bytes[cursor].is_ascii_whitespace()
                    && bytes[cursor] != b'>'
                {
                    cursor += 1;
                }
                (start, cursor)
            }
            None => return None,
        };
        if name.eq_ignore_ascii_case(wanted) {
            return Some(decode_entities(&tag[value_start..value_end]));
        }
        cursor = cursor.saturating_add(1);
    }
    None
}

fn is_attribute_name_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b':')
}

fn clean_text(value: String) -> Option<String> {
    let mut without_tags = String::with_capacity(value.len());
    let mut in_tag = false;
    for character in value.chars() {
        match character {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => without_tags.push(character),
            _ => {}
        }
    }
    let decoded = decode_entities(&without_tags);
    let collapsed = decoded.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return None;
    }
    Some(collapsed.chars().take(240).collect())
}

fn decode_entities(value: &str) -> String {
    let mut result = String::with_capacity(value.len());
    let mut rest = value;
    while let Some(index) = rest.find('&') {
        result.push_str(&rest[..index]);
        let entity_start = &rest[index + 1..];
        let Some(end) = entity_start.find(';').filter(|end| *end <= 12) else {
            result.push('&');
            rest = entity_start;
            continue;
        };
        let entity = &entity_start[..end];
        let decoded = match entity {
            "amp" => Some('&'),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "quot" => Some('"'),
            "apos" | "#39" => Some('\''),
            "nbsp" => Some(' '),
            value if value.starts_with("#x") || value.starts_with("#X") => {
                u32::from_str_radix(&value[2..], 16)
                    .ok()
                    .and_then(char::from_u32)
            }
            value if value.starts_with('#') => value[1..].parse().ok().and_then(char::from_u32),
            _ => None,
        };
        if let Some(character) = decoded {
            result.push(character);
        } else {
            result.push('&');
            result.push_str(entity);
            result.push(';');
        }
        rest = &entity_start[end + 1..];
    }
    result.push_str(rest);
    result
}
