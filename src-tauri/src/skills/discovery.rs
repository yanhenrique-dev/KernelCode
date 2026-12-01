//! Skill roots, filtering and directory walking.
//!
//! Discovery mirrors the official v2 roots from low to high precedence, skips
//! disabled paths before id deduplication and bounds every scan so a cloned
//! repository cannot turn a skills root into an unbounded walk.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use crate::fs::expand_home;

use super::frontmatter::parse_frontmatter;
use super::model::DiscoveredSkill;

const MAX_SKILLS: usize = 5_000;
pub(super) const MAX_FRONTMATTER_BYTES: usize = 16 * 1024;
const MAX_SKILL_WALK_DEPTH: usize = 8;
/// Hard ceiling for a single scan. The output cap is applied after walking,
/// so a symlink farm or a configured `/` needs its own bound.
const MAX_SKILL_SCAN_ENTRIES: usize = 20_000;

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

pub(super) fn normalize_path_for_compare(path: &str) -> String {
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
pub(super) fn utf8_prefix(bytes: Vec<u8>) -> Option<String> {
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
