//! Behavior pins for skill discovery and frontmatter parsing.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use super::discovery::{
    list_skills_from, normalize_path_for_compare, utf8_prefix, MAX_FRONTMATTER_BYTES,
};
use super::frontmatter::{parse_frontmatter, unquote};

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
    let personal_skill_path = crate::fs::path_to_js(&home.0.join(".agents/skills/review/SKILL.md"));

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
