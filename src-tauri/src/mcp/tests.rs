use std::path::Path;

use serde_json::Value;

use super::config::{opencode_config_path, server_from_json, write_opencode_server};
use super::discovery::{add_json_servers, discover, read_json};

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
    assert!(server_from_json("different", r#"{"mcpServers":{"docs":{"command":"npx"}}}"#).is_err());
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
    jsonc_parser::parse_to_serde_value(&std::fs::read_to_string(path).unwrap(), &Default::default())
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
    assert!(write_opencode_server(&path, "docs", serde_json::json!({"command":"npx"})).is_err());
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
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-root-{}", uuid::Uuid::new_v4()));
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
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-mixed-{}", uuid::Uuid::new_v4()));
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
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-names-{}", uuid::Uuid::new_v4()));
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
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-dupe-{}", uuid::Uuid::new_v4()));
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
        opencode_config_path(&project, "project", None).unwrap(),
        project.join("opencode.jsonc")
    );
    std::fs::remove_file(project.join("opencode.jsonc")).unwrap();
    std::fs::create_dir_all(project.join(".opencode")).unwrap();
    std::fs::write(project.join(".opencode/opencode.jsonc"), "{}").unwrap();
    assert_eq!(
        opencode_config_path(&project, "project", None).unwrap(),
        project.join(".opencode/opencode.jsonc")
    );
    let custom = root.join("custom.jsonc");
    assert_eq!(
        opencode_config_path(&project, "user", Some(&custom)).unwrap(),
        custom
    );
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn concurrent_additions_keep_every_server() {
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-lock-{}", uuid::Uuid::new_v4()));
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

    let root = std::env::temp_dir().join(format!("kernelcode-mcp-mode-{}", uuid::Uuid::new_v4()));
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
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-write-{}", uuid::Uuid::new_v4()));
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
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-read-{}", uuid::Uuid::new_v4()));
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

fn add_project_server(project: &Path, name: &str, config: &str) -> crate::error::AppResult<()> {
    tauri::async_runtime::block_on(super::commands::mcp_add(
        project.to_string_lossy().into_owned(),
        "opencode".into(),
        "project".into(),
        name.into(),
        config.into(),
    ))
}

#[cfg(unix)]
#[test]
fn project_scope_refuses_a_symlinked_opencode_directory() {
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-link-{}", uuid::Uuid::new_v4()));
    let project = root.join("project");
    let global = root.join("global");
    std::fs::create_dir_all(&project).unwrap();
    std::fs::create_dir_all(&global).unwrap();
    let global_config = global.join("opencode.json");
    let original = b"{\n  \"mcp\": {\n    \"servers\": {\n      \"keep\": {\"type\": \"local\", \"command\": [\"node\"]}\n    }\n  }\n}\n";
    std::fs::write(&global_config, original).unwrap();
    std::os::unix::fs::symlink(&global, project.join(".opencode")).unwrap();

    let result = add_project_server(&project, "docs", r#"{"command":"npx"}"#);

    assert_eq!(
        std::fs::read(&global_config).unwrap(),
        original,
        "the global config must stay byte-for-byte intact"
    );
    let error = result.expect_err("a symlinked project config directory must be refused");
    assert!(
        error.to_string().contains("symlinked project config"),
        "{error}"
    );
    assert!(!project.join("opencode.json").exists());
    std::fs::remove_dir_all(root).unwrap();
}

#[cfg(unix)]
#[test]
fn project_scope_refuses_a_symlinked_config_file() {
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-link-{}", uuid::Uuid::new_v4()));
    let project = root.join("project");
    let global = root.join("global");
    std::fs::create_dir_all(&project).unwrap();
    std::fs::create_dir_all(&global).unwrap();
    let global_config = global.join("opencode.json");
    let original =
        b"{\"mcp\":{\"servers\":{\"keep\":{\"type\":\"local\",\"command\":[\"node\"]}}}}\n";
    std::fs::write(&global_config, original).unwrap();
    std::os::unix::fs::symlink(&global_config, project.join("opencode.json")).unwrap();

    let result = add_project_server(&project, "docs", r#"{"command":"npx"}"#);

    assert_eq!(
        std::fs::read(&global_config).unwrap(),
        original,
        "the global config must stay byte-for-byte intact"
    );
    let error = result.expect_err("a symlinked project config file must be refused");
    assert!(
        error.to_string().contains("symlinked project config"),
        "{error}"
    );
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn project_scope_writes_into_a_real_opencode_directory() {
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-real-{}", uuid::Uuid::new_v4()));
    let project = root.join("project");
    std::fs::create_dir_all(project.join(".opencode")).unwrap();
    std::fs::write(project.join(".opencode/opencode.json"), "{}").unwrap();

    add_project_server(&project, "docs", r#"{"command":"npx"}"#).unwrap();

    let config = parse_written(&project.join(".opencode/opencode.json"));
    assert_eq!(
        config["mcp"]["servers"]["docs"]["command"],
        serde_json::json!(["npx"])
    );
    assert!(!project.join("opencode.json").exists());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn user_scope_keeps_writing_to_its_own_config() {
    let root = std::env::temp_dir().join(format!("kernelcode-mcp-user-{}", uuid::Uuid::new_v4()));
    let project = root.join("project");
    std::fs::create_dir_all(&project).unwrap();
    let custom = root.join("user/opencode.json");

    let path = opencode_config_path(&project, "user", Some(&custom)).unwrap();
    write_opencode_server(&path, "docs", serde_json::json!({"command": "npx"})).unwrap();

    assert_eq!(
        parse_written(&custom)["mcp"]["servers"]["docs"]["command"],
        serde_json::json!(["npx"])
    );
    std::fs::remove_dir_all(root).unwrap();
}
