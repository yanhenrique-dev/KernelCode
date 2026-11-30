use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::dirs_home;
use crate::error::AppResult;
use crate::fs::expand_home;

const MAX_SKILLS: usize = 5_000;
const MAX_FRONTMATTER_BYTES: usize = 16 * 1024;
const MAX_SKILL_WALK_DEPTH: usize = 8;
/// Hard ceiling for a single scan. The output cap is applied after walking,
/// so a symlink farm or a configured `/` needs its own bound.
const MAX_SKILL_SCAN_ENTRIES: usize = 20_000;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredSkill {
    /// Path-derived skill id: the source directory containing `SKILL.md`, or
    /// the file stem for flat `<skill-id>.md` skills. Used for `/id` tokens.
    pub id: String,
    pub name: String,
    pub description: String,
    pub path: String,
    pub scope: String,
    pub source: String,
}

struct DisabledFilter {
    normalized: HashSet<String>,
    canonical: HashSet<PathBuf>,
}

impl DisabledFilter {
    fn new(paths: Option<&[String]>) -> Option<Self> {
        let paths = paths?;
        if paths.is_empty() {
            return None;
        }
        let normalized = paths
            .iter()
            .map(|p| normalize_path_for_compare(p))
            .collect();
        let canonical = paths
            .iter()
            .filter_map(|p| std::fs::canonicalize(expand_home(p)).ok())
            .collect();
        Some(Self {
            normalized,
            canonical,
        })
    }

    fn is_disabled(&self, path: &str) -> bool {
        let normalized = normalize_path_for_compare(path);
        if self.normalized.contains(&normalized) {
            return true;
        }
        !self.canonical.is_empty()
            && std::fs::canonicalize(path).is_ok_and(|canon| self.canonical.contains(&canon))
    }
}

fn normalize_path_for_compare(path: &str) -> String {
    use std::path::Component;

    // Stored preferences are usually absolute already, but the settings UI
    // accepts `~` and a trailing separator. Normalize both so a disabled path
    // still matches the path discovery reports.
    let expanded = expand_home(path);
    let mut normalized = PathBuf::new();
    for component in expanded.components() {
        if component == Component::CurDir {
            continue;
        }
        normalized.push(component.as_os_str());
    }
    let mut normalized = normalized.to_string_lossy().into_owned();
    while normalized.len() > 1 && normalized.ends_with(std::path::MAIN_SEPARATOR) {
        normalized.pop();
    }
    normalized
}

/// Skills visible for the open project, mirroring the official v2 discovery
/// roots from low to high precedence so the later source wins for the same id:
/// `~/.claude/skills`, `<project>/.claude/skills`, `~/.agents/skills`,
/// `<project>/.agents/skills`, `~/.config/opencode/skills` and
/// `<project>/.opencode/skills`. The `skills` array in the user and project
/// config adds explicit roots on top of those, with relative entries resolved
/// against the project directory. Excludes disabled paths before the id dedupe
/// so a lower-priority enabled skill with the same id can fall through.
#[tauri::command(async)]
pub fn list_skills(
    cwd: String,
    disabled_paths: Option<Vec<String>>,
) -> AppResult<Vec<DiscoveredSkill>> {
    let project = expand_home(&cwd);
    let home = dirs_home().map(PathBuf::from);
    Ok(list_skills_from(
        &project,
        home.as_deref(),
        None,
        disabled_paths.as_deref(),
    ))
}

pub(crate) fn list_skills_from(
    project: &Path,
    home: Option<&Path>,
    config_dir: Option<&Path>,
    disabled_paths: Option<&[String]>,
) -> Vec<DiscoveredSkill> {
    let disabled_filter = DisabledFilter::new(disabled_paths);
    let mut by_id: HashMap<String, DiscoveredSkill> = HashMap::new();
    let mut seen_roots: HashSet<PathBuf> = HashSet::new();

    let mut add_root = |root: PathBuf, scope: &str, source: &str| {
        if by_id.len() >= MAX_SKILLS {
            return;
        }
        let key = std::fs::canonicalize(&root).unwrap_or(root.clone());
        if !seen_roots.insert(key) {
            return;
        }
        for skill in scan_root(&root, scope, source) {
            if disabled_filter
                .as_ref()
                .is_some_and(|f| f.is_disabled(&skill.path))
            {
                continue;
            }
            if by_id.len() >= MAX_SKILLS {
                break;
            }
            by_id.insert(skill.id.clone(), skill);
        }
    };

    if let Some(home) = home {
        add_root(home.join(".claude/skills"), "user", "claude");
    }
    add_root(project.join(".claude/skills"), "project", "claude");
    if let Some(home) = home {
        add_root(home.join(".agents/skills"), "user", "agents");
    }
    add_root(project.join(".agents/skills"), "project", "agents");
    let config_dir = config_dir
        .map(Path::to_path_buf)
        .unwrap_or_else(crate::opencode_paths::opencode_config_dir);
    add_root(config_dir.join("skills"), "user", "opencode");
    add_root(project.join(".opencode/skills"), "project", "opencode");

    // Explicit `skills` entries are more specific than convention roots, so
    // they come last and win id collisions.
    for root in configured_skill_roots(project, &user_config_paths(&config_dir)) {
        add_root(root, "user", "opencode");
    }
    for root in configured_skill_roots(project, &project_config_paths(project)) {
        add_root(root, "project", "opencode");
    }
    let mut out: Vec<DiscoveredSkill> = by_id.into_values().collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

fn user_config_paths(config_dir: &Path) -> Vec<PathBuf> {
    let mut paths = Vec::new();
    if let Some(custom) = std::env::var_os("OPENCODE_CONFIG") {
        paths.push(PathBuf::from(custom));
    }
    paths.push(config_dir.join("opencode.jsonc"));
    paths.push(config_dir.join("opencode.json"));
    paths
}

/// OpenCode 2.x reads the config of the exact project directory and of its
/// `.opencode` subdirectory; it does not inherit configs from ancestors.
fn project_config_paths(project: &Path) -> Vec<PathBuf> {
    vec![
        project.join("opencode.jsonc"),
        project.join("opencode.json"),
        project.join(".opencode/opencode.jsonc"),
        project.join(".opencode/opencode.json"),
    ]
}

/// Collect the `skills` array from each config file. Entries must be
/// directories: v2 ignores a path to an individual `.md` file.
fn configured_skill_roots(project: &Path, config_paths: &[PathBuf]) -> Vec<PathBuf> {
    let mut roots = Vec::new();
    for path in config_paths {
        let Some(config) = read_config(path) else {
            continue;
        };
        let Some(entries) = config.get("skills").and_then(serde_json::Value::as_array) else {
            continue;
        };
        for entry in entries.iter().filter_map(serde_json::Value::as_str) {
            let entry = entry.trim();
            if entry.is_empty() {
                continue;
            }
            let expanded = expand_home(entry);
            let resolved = if expanded.is_absolute() {
                expanded
            } else {
                project.join(expanded)
            };
            if resolved.is_dir() {
                roots.push(resolved);
            }
        }
    }
    roots
}

fn read_config(path: &Path) -> Option<serde_json::Value> {
    let raw = std::fs::read_to_string(path).ok()?;
    jsonc_parser::parse_to_serde_value(&raw, &Default::default())
        .ok()
        .flatten()
}

/// Scans a source root with the official layout: `SKILL.md` inside
/// directories (grouped subdirectories allowed) and flat `<skill-id>.md`
/// files directly under the root. Scan order is sorted; the caller resolves
/// id collisions with later-wins precedence.
fn scan_root(root: &Path, scope: &str, source: &str) -> Vec<DiscoveredSkill> {
    let mut out = Vec::new();
    let mut visited = 0usize;
    scan_dir(root, scope, source, 0, &mut visited, &mut out);
    out
}

fn scan_dir(
    dir: &Path,
    scope: &str,
    source: &str,
    depth: usize,
    visited: &mut usize,
    out: &mut Vec<DiscoveredSkill>,
) {
    if depth > MAX_SKILL_WALK_DEPTH || *visited >= MAX_SKILL_SCAN_ENTRIES {
        return;
    }
    let Ok(reader) = std::fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<PathBuf> = reader.flatten().map(|ent| ent.path()).collect();
    entries.sort();
    for path in entries {
        *visited += 1;
        if *visited > MAX_SKILL_SCAN_ENTRIES {
            return;
        }
        // Follow only real directories: a cloned repository must not be able
        // to turn a skills root into a walk of $HOME or a symlink cycle.
        let is_symlink = std::fs::symlink_metadata(&path)
            .map(|metadata| metadata.file_type().is_symlink())
            .unwrap_or(false);
        if is_symlink {
            continue;
        }
        if path.is_dir() {
            let Some(folder) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if folder.starts_with('.') || folder == "skills-cursor" || folder == "node_modules" {
                continue;
            }
            if let Some(skill) = skill_md_path(&path)
                .and_then(|skill_md| read_skill_file(&skill_md, folder, scope, source))
            {
                out.push(skill);
            }
            scan_dir(&path, scope, source, depth + 1, visited, out);
            continue;
        }
        // Flat skills live directly under the source root.
        if depth > 0 {
            continue;
        }
        let Some(file) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let lower = file.to_ascii_lowercase();
        if !lower.ends_with(".md") || lower == "skill.md" {
            continue;
        }
        let stem = &file[..file.len() - 3];
        if let Some(skill) = read_skill_file(&path, stem, scope, source) {
            out.push(skill);
        }
    }
}

fn read_skill_file(
    path: &Path,
    id_fallback: &str,
    scope: &str,
    source: &str,
) -> Option<DiscoveredSkill> {
    let id = slug_name(id_fallback);
    if id.is_empty() {
        return None;
    }
    let Ok(bytes) = read_prefix(path, MAX_FRONTMATTER_BYTES) else {
        return None;
    };
    let text = utf8_prefix(bytes)?;
    let (front_name, description) = parse_frontmatter(&text);
    let name = front_name
        .filter(|n| !n.trim().is_empty())
        .unwrap_or_else(|| id.clone());
    Some(DiscoveredSkill {
        id,
        name,
        description,
        path: crate::fs::path_to_js(path),
        scope: scope.to_string(),
        source: source.to_string(),
    })
}

fn skill_md_path(dir: &Path) -> Option<PathBuf> {
    let upper = dir.join("SKILL.md");
    if upper.is_file() {
        return Some(upper);
    }
    let lower = dir.join("skill.md");
    if lower.is_file() {
        return Some(lower);
    }
    None
}

fn read_prefix(path: &Path, max: usize) -> std::io::Result<Vec<u8>> {
    use std::io::Read;
    let file = std::fs::File::open(path)?;
    let mut buf = Vec::with_capacity(max.min(4096));
    file.take(max as u64).read_to_end(&mut buf)?;
    Ok(buf)
}

/// Decodes the bytes from `read_prefix`, which can stop in the middle of a
/// multi-byte character. Removes an incomplete character at the end.
/// Rejects other invalid UTF-8.
fn utf8_prefix(bytes: Vec<u8>) -> Option<String> {
    match String::from_utf8(bytes) {
        Ok(text) => Some(text),
        Err(err) if err.utf8_error().error_len().is_none() => {
            let valid = err.utf8_error().valid_up_to();
            let mut bytes = err.into_bytes();
            bytes.truncate(valid);
            String::from_utf8(bytes).ok()
        }
        Err(_) => None,
    }
}

fn parse_frontmatter(text: &str) -> (Option<String>, String) {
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

fn unquote(value: &str) -> String {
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

fn slug_name(raw: &str) -> String {
    let mut out = String::new();
    let mut dash = false;
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            dash = false;
        } else if !out.is_empty() && !dash {
            out.push('-');
            dash = true;
        }
    }
    while out.ends_with('-') {
        out.pop();
    }
    if out.len() > 64 {
        out.truncate(64);
        while out.ends_with('-') {
            out.pop();
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::ErrorKind;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static TMP_SEQ: AtomicU64 = AtomicU64::new(0);

    struct Tmp(PathBuf);
    impl Drop for Tmp {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn tmp(label: &str) -> Tmp {
        loop {
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
            let dir = std::env::temp_dir().join(format!(
                "kernelcode-skills-{label}-{}-{stamp}-{seq}",
                std::process::id()
            ));
            match std::fs::create_dir(&dir) {
                Ok(()) => return Tmp(dir),
                Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
                Err(error) => panic!("{}", error),
            }
        }
    }

    fn write_skill(root: &Path, folder: &str, body: &str) {
        let dir = root.join(folder);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("SKILL.md"), body).unwrap();
    }

    #[test]
    fn parse_frontmatter_reads_name_and_folded_description() {
        let (name, desc) = parse_frontmatter(
            "---\nname: review-pr\ndescription: >\n  Review pull requests.\n  Use when asked to review.\n---\n\n# hi\n",
        );
        assert_eq!(name.as_deref(), Some("review-pr"));
        assert_eq!(desc, "Review pull requests. Use when asked to review.");
    }

    #[test]
    fn unquote_decodes_yaml_escapes() {
        assert_eq!(
            unquote(r#""This skill embodies \"Clean Code\".""#),
            "This skill embodies \"Clean Code\"."
        );
        assert_eq!(unquote(r#""Line one\nLine two""#), "Line one\nLine two");
        assert_eq!(unquote(r#""Tab\there""#), "Tab\there");
        assert_eq!(unquote(r#""Unicode \u00e9""#), "Unicode é");
        assert_eq!(unquote("'It''s fine'"), "It's fine");
        // Unknown escapes stay readable instead of eating the backslash.
        assert_eq!(unquote(r#""Keep \q""#), r#"Keep \q"#);
    }

    #[test]
    fn parse_frontmatter_decodes_quoted_description() {
        let (name, desc) = parse_frontmatter(
            "---\nname: clean-code\ndescription: \"Use \\\"Clean Code\\\" principles.\"\n---\n",
        );
        assert_eq!(name.as_deref(), Some("clean-code"));
        assert_eq!(desc, "Use \"Clean Code\" principles.");
    }

    #[test]
    fn compare_paths_normalize_curdir_and_trailing_separator() {
        assert_eq!(
            normalize_path_for_compare("/tmp/skills/./clean/"),
            "/tmp/skills/clean"
        );
    }

    #[test]
    fn parse_frontmatter_without_frontmatter_returns_no_name() {
        let (name, desc) = parse_frontmatter("# no yaml\n");
        assert_eq!(name, None);
        assert_eq!(desc, "");
    }

    #[test]
    fn utf8_prefix_drops_only_a_cut_character() {
        // 2-byte, 3-byte and 4-byte characters, with each possible cut.
        for text in ["abж", "ab€", "ab😀"] {
            let bytes = text.as_bytes();
            let last = text.chars().last().unwrap().len_utf8();
            for removed in 1..last {
                let cut = bytes[..bytes.len() - removed].to_vec();
                assert_eq!(utf8_prefix(cut).as_deref(), Some("ab"));
            }
            assert_eq!(utf8_prefix(bytes.to_vec()).as_deref(), Some(text));
        }
        assert_eq!(utf8_prefix(vec![b'a', 0xff, b'b']), None);
    }

    #[test]
    fn lists_large_skill_when_prefix_cuts_a_character() {
        let project = tmp("proj");
        let home = tmp("home");
        let mut body = String::from("---\nname: big-cyrillic\ndescription: Big skill\n---\n");
        // Put the first byte of a 2-byte character at the last byte of the prefix.
        while body.len() < MAX_FRONTMATTER_BYTES - 1 {
            body.push('x');
        }
        body.push_str(&"ж".repeat(1_000));
        write_skill(&home.0.join(".agents/skills"), "big-cyrillic", &body);

        let config_dir = tmp("config");
        let skills = list_skills_from(&project.0, Some(&home.0), Some(&config_dir.0), None);
        let skill = skills.iter().find(|s| s.name == "big-cyrillic").unwrap();
        assert_eq!(skill.description, "Big skill");
    }

    #[test]
    fn later_sources_win_by_id_across_official_roots() {
        let project = tmp("proj");
        let home = tmp("home");
        write_skill(
            &home.0.join(".claude/skills"),
            "ship",
            "---\nname: ship\ndescription: Claude ship\n---\n",
        );
        write_skill(
            &project.0.join(".agents/skills"),
            "ship",
            "---\nname: ship\ndescription: Agents ship\n---\n",
        );
        write_skill(
            &project.0.join(".opencode/skills"),
            "ship",
            "---\nname: ship\ndescription: OpenCode ship\n---\n",
        );
        write_skill(
            &home.0.join(".agents/skills"),
            "greet",
            "---\nname: greet\ndescription: Agents greet\n---\n",
        );
        write_skill(
            &home.0.join("skills"),
            "greet",
            "---\nname: greet\ndescription: Config greet\n---\n",
        );
        write_skill(
            &project.0.join(".grok/skills"),
            "grok-only",
            "---\nname: grok-only\ndescription: Grok native\n---\n",
        );

        // The helper resolves user config from OPENCODE_CONFIG_DIR.
        let skills = list_skills_from(&project.0, Some(&home.0), Some(&home.0), None);
        let ship = skills.iter().find(|s| s.id == "ship").unwrap();
        assert_eq!(ship.description, "OpenCode ship");
        assert_eq!(ship.source, "opencode");
        assert_eq!(ship.scope, "project");

        let greet = skills.iter().find(|s| s.id == "greet").unwrap();
        assert_eq!(greet.description, "Config greet");
        assert_eq!(greet.source, "opencode");
        assert_eq!(greet.scope, "user");

        assert!(!skills.iter().any(|s| s.name == "grok-only"));
    }

    #[test]
    fn reads_skills_roots_from_user_and_project_configs() {
        let project = tmp("proj-config-skills");
        let config_dir = tmp("config-config-skills");
        let home = tmp("home-config-skills");

        // A convention root and an explicit root both define the same id; the
        // explicit entry must win.
        write_skill(
            &project.0.join(".opencode/skills"),
            "ship",
            "---\nname: ship\ndescription: Convention ship\n---\n",
        );
        write_skill(
            &project.0.join("project-custom"),
            "ship",
            "---\nname: ship\ndescription: Configured ship\n---\n",
        );
        write_skill(
            &project.0.join("user-custom"),
            "personal",
            "---\nname: personal\ndescription: User config skill\n---\n",
        );
        std::fs::write(
            config_dir.0.join("opencode.json"),
            r#"{"skills":["./user-custom"]}"#,
        )
        .unwrap();
        std::fs::write(
            project.0.join(".opencode/opencode.json"),
            r#"{"skills":["./project-custom"]}"#,
        )
        .unwrap();

        let skills = list_skills_from(&project.0, Some(&home.0), Some(&config_dir.0), None);

        let ship = skills.iter().find(|s| s.id == "ship").unwrap();
        assert_eq!(ship.description, "Configured ship");
        assert_eq!(ship.scope, "project");
        assert_eq!(ship.source, "opencode");

        let personal = skills.iter().find(|s| s.id == "personal").unwrap();
        assert_eq!(personal.scope, "user");
        assert_eq!(personal.source, "opencode");
    }

    #[test]
    fn skills_config_accepts_jsonc_and_absolute_paths() {
        let project = tmp("proj-config-jsonc");
        let config_dir = tmp("config-config-jsonc");
        let home = tmp("home-config-jsonc");
        let external = tmp("external-skills");
        write_skill(
            &external.0,
            "outside",
            "---\nname: outside\ndescription: Outside project\n---\n",
        );
        let absolute = crate::fs::path_to_js(&external.0);
        std::fs::write(
            project.0.join("opencode.jsonc"),
            format!("{{\n  // explicit roots\n  \"skills\": [\n    \"{absolute}\",\n  ],\n}}\n"),
        )
        .unwrap();

        let skills = list_skills_from(&project.0, Some(&home.0), Some(&config_dir.0), None);
        let outside = skills.iter().find(|s| s.id == "outside").unwrap();
        assert_eq!(outside.description, "Outside project");
        assert_eq!(outside.scope, "project");
    }

    #[test]
    fn skills_config_ignores_file_entries_and_wrong_types() {
        let project = tmp("proj-config-files");
        let config_dir = tmp("config-config-files");
        let home = tmp("home-config-files");
        std::fs::create_dir_all(project.0.join("single-skill")).unwrap();
        std::fs::write(
            project.0.join("single-skill/SKILL.md"),
            "---\nname: single-skill\ndescription: Single skill\n---\n",
        )
        .unwrap();
        std::fs::write(
            project.0.join("flat.md"),
            "---\nname: flat-file\ndescription: Flat file\n---\n",
        )
        .unwrap();
        std::fs::write(
            project.0.join("opencode.json"),
            r#"{"skills":["./flat.md","./single-skill/SKILL.md",42,""]}"#,
        )
        .unwrap();

        let skills = list_skills_from(&project.0, Some(&home.0), Some(&config_dir.0), None);
        assert!(skills.is_empty());
    }

    #[test]
    fn project_config_is_not_inherited_from_an_ancestor_directory() {
        let root = tmp("proj-config-ancestor");
        let config_dir = tmp("config-config-ancestor");
        let project = root.0.join("nested/project");
        std::fs::create_dir_all(&project).unwrap();
        write_skill(
            &root.0.join("ancestor-skills"),
            "inherited",
            "---\nname: inherited\ndescription: From an ancestor\n---\n",
        );
        std::fs::write(
            root.0.join("opencode.json"),
            r#"{"skills":["./ancestor-skills"]}"#,
        )
        .unwrap();

        let skills = list_skills_from(&project, None, Some(&config_dir.0), None);
        assert!(!skills.iter().any(|s| s.id == "inherited"));
    }

    #[test]
    fn discovers_flat_files_and_nested_grouped_skills() {
        let project = tmp("proj-flat");
        let root = project.0.join(".opencode/skills");
        std::fs::create_dir_all(root.join("teams/release")).unwrap();
        std::fs::create_dir_all(root.join("release")).unwrap();
        std::fs::write(
            root.join("clip.md"),
            "---\ndescription: Flat clip\n---\n\nFlat body.\n",
        )
        .unwrap();
        std::fs::write(
            root.join("teams/release/SKILL.md"),
            "---\nname: Nested Release\ndescription: Nested release\n---\n\nNested body.\n",
        )
        .unwrap();
        std::fs::write(
            root.join("release/SKILL.md"),
            "---\nname: Git Release\ndescription: Shallow release\n---\n\nShallow body.\n",
        )
        .unwrap();
        std::fs::write(
            root.join("teams/orphan.md"),
            "---\ndescription: Not a root flat file\n---\n",
        )
        .unwrap();

        let config_dir = tmp("config");
        let skills = list_skills_from(&project.0, None, Some(&config_dir.0), None);
        // ids: clip + release. The nested grouped dir wins the release id
        // (later in sorted scan order), and nested flat files are ignored.
        assert_eq!(skills.len(), 2);
        let release = skills.iter().find(|s| s.id == "release").unwrap();
        assert_eq!(release.name, "Nested Release");
        assert_eq!(release.description, "Nested release");
        assert_eq!(release.source, "opencode");
        let clip = skills.iter().find(|s| s.id == "clip").unwrap();
        assert_eq!(clip.name, "clip");
        assert_eq!(clip.description, "Flat clip");
        assert!(clip.path.ends_with("clip.md"));
        assert_eq!(clip.scope, "project");
    }

    #[test]
    fn lists_large_catalogs_from_every_root() {
        let project = tmp("proj");
        let home = tmp("home");
        for index in 0..1_400 {
            let name = format!("shared-{index:04}");
            write_skill(
                &home.0.join(".agents/skills"),
                &name,
                &format!("---\nname: {name}\ndescription: Shared skill {index}\n---\n"),
            );
        }

        let config_dir = tmp("config");
        let skills = list_skills_from(&project.0, Some(&home.0), Some(&config_dir.0), None);
        assert_eq!(skills.len(), 1_400);
        assert!(skills.iter().any(|s| s.name == "shared-1399"));
    }

    #[cfg(unix)]
    #[test]
    fn does_not_follow_directory_symlinks_out_of_a_skill_root() {
        let project = tmp("symlink-project");
        let external = tmp("symlink-external");
        write_skill(
            &external.0,
            "outside",
            "---\nname: outside\ndescription: Outside\n---\n",
        );
        let root = project.0.join(".agents/skills");
        std::fs::create_dir_all(&root).unwrap();
        std::os::unix::fs::symlink(&external.0, root.join("linked")).unwrap();
        let config_dir = tmp("symlink-config");

        let skills = list_skills_from(&project.0, None, Some(&config_dir.0), None);

        assert!(skills.iter().all(|skill| skill.id != "outside"));
    }

    #[test]
    fn skips_dirs_without_skill_md() {
        let project = tmp("empty");
        std::fs::create_dir_all(project.0.join(".agents/skills/nope")).unwrap();
        let config_dir = tmp("config");
        let skills = list_skills_from(&project.0, None, Some(&config_dir.0), None);
        assert!(skills.is_empty());
    }
    #[test]
    fn disabled_project_skill_falls_back_to_same_name_personal_skill() {
        let project = tmp("proj-fallback");
        let home = tmp("home-fallback");
        let config_dir = tmp("config");
        write_skill(
            &project.0.join(".agents/skills"),
            "review",
            "---\nname: review\ndescription: Project review\n---\n",
        );
        write_skill(
            &home.0.join(".agents/skills"),
            "review",
            "---\nname: review\ndescription: Personal review\n---\n",
        );

        let project_skill_path =
            crate::fs::path_to_js(&project.0.join(".agents/skills/review/SKILL.md"));
        let personal_skill_path =
            crate::fs::path_to_js(&home.0.join(".agents/skills/review/SKILL.md"));

        // 1. When neither is disabled, project skill wins.
        let enabled_skills = list_skills_from(&project.0, Some(&home.0), Some(&config_dir.0), None);
        let review = enabled_skills.iter().find(|s| s.name == "review").unwrap();
        assert_eq!(review.description, "Project review");
        assert_eq!(review.path, project_skill_path);
        assert_eq!(review.scope, "project");

        // 2. When only project skill is disabled, personal skill is active fallback.
        let fallback_skills = list_skills_from(
            &project.0,
            Some(&home.0),
            Some(&config_dir.0),
            Some(std::slice::from_ref(&project_skill_path)),
        );
        let review = fallback_skills.iter().find(|s| s.name == "review").unwrap();
        assert_eq!(review.description, "Personal review");
        assert_eq!(review.path, personal_skill_path);
        assert_eq!(review.scope, "user");

        // 3. When project skill is re-enabled, project skill wins again.
        let restored_skills =
            list_skills_from(&project.0, Some(&home.0), Some(&config_dir.0), Some(&[]));
        let review = restored_skills.iter().find(|s| s.name == "review").unwrap();
        assert_eq!(review.description, "Project review");
        assert_eq!(review.path, project_skill_path);

        // 4. When both are disabled, skill is omitted from catalog.
        let none_skills = list_skills_from(
            &project.0,
            Some(&home.0),
            Some(&config_dir.0),
            Some(&[project_skill_path.clone(), personal_skill_path.clone()]),
        );
        assert!(none_skills.iter().all(|s| s.name != "review"));

        // 5. When lower-priority personal skill is disabled, project winner is unaffected.
        let winner_skills = list_skills_from(
            &project.0,
            Some(&home.0),
            Some(&config_dir.0),
            Some(std::slice::from_ref(&personal_skill_path)),
        );
        let review = winner_skills.iter().find(|s| s.name == "review").unwrap();
        assert_eq!(review.description, "Project review");
        assert_eq!(review.path, project_skill_path);
    }
}
