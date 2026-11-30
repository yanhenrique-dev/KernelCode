export const enSettingsConnections = {
  "settings.opencode.refresh": "Refresh",
  "settings.opencode.check_updates": "Check for updates",
  "settings.opencode.update_all": "Update all",
  "settings.opencode.update": "Update",
  "settings.opencode.updating": "Updating…",
  "settings.opencode.loading": "Reading plugins and configuration…",
  "settings.opencode.error": "Could not read the OpenCode state.\n\n{detail}",
  "settings.opencode.stream_filter.title": "Event stream",
  "settings.opencode.stream_filter.description":
      "Decide which events the OpenCode service sends to the app.",
  "settings.opencode.stream_filter.label": "Only the events this build handles",
  "settings.opencode.stream_filter.row_description":
      "Off: everything is sent and the app drops what it does not use. On: the server sends only the events the app uses; event types from newer OpenCode releases are ignored.",
  "settings.opencode.plugins": "Installed plugins",
  "settings.opencode.plugins_description":
      "Plugins you installed for this project or your account. OpenCode's built-ins stay hidden.",
  "settings.opencode.plugins_empty": "No plugins installed",
  "settings.opencode.plugins_empty_description":
      "OpenCode's own tools and providers still run; they are not user plugins and stay out of this list.",
  "settings.opencode.native_show": "Show built-in plugins ({count})",
  "settings.opencode.native_hide": "Hide built-in plugins",
  "settings.opencode.source.builtin": "Native",
  "settings.opencode.source.package": "npm package",
  "settings.opencode.source.local": "Local plugin",
  "settings.opencode.source.other": "Plugin",
  "settings.opencode.state.active": "Active",
  "settings.opencode.state.pending": "Pending",
  "settings.opencode.state.loading": "Loading",
  "settings.opencode.state.failed": "Failed",
  "settings.opencode.state.disabled": "Disabled",
  "settings.opencode.update_hint":
      "Updating a plugin restarts the OpenCode service. Sessions stay saved and the event stream reconnects. KernelCode does not install or remove OpenCode plugins; edit the project or user config for that.",
  "settings.opencode.config": "Configuration files",
  "settings.opencode.config_description":
      "In the order OpenCode reads them. The first one wins.",
  "settings.opencode.config_empty":
      "OpenCode reported no configuration files for this project.",
  "settings.opencode.config_directory": "directory",
  "settings.opencode.config_document": "document",
  "settings.opencode.config_keys": "{count} keys",
  "settings.opencode.reveal": "Reveal",
  "settings.opencode.config_readonly":
      "Configuration is read-only here. Edit the file to change it. Permission rules and workspace policies live in Permissions.",
  "settings.opencode.status_failed": "Failed to load",
  "settings.opencode.status_outdated": "Update available",
  "settings.worktrees.project.label": "Project worktrees",
  "settings.worktrees.create": "Create worktree",
  "settings.worktrees.intro":
      "Sessions can share a worktree. Deleting one keeps its sessions by default and discards uncommitted changes. Its branch and commits are kept.",
  "settings.worktrees.refresh": "Refresh",
  "settings.worktrees.refresh_aria": "Refresh worktrees",
  "settings.worktrees.refresh_failed":
      "Refresh failed: {error}. Click to retry.",
  "settings.worktrees.add_project": "Add a project to manage its worktrees.",
  "settings.worktrees.loading": "Loading worktrees…",
  "settings.worktrees.empty_title": "No additional worktrees",
  "settings.worktrees.empty_body":
      "Create a worktree to work on another branch in a separate folder.",
  "settings.worktrees.unlock_first": "Unlock this worktree in Git first",
  "settings.worktrees.branch_first":
      "Create a branch before deleting this detached worktree",
  "settings.worktrees.selected_folder": "Selected project folder",
  "settings.worktrees.current_branch": "Current branch: {branch}",
  "settings.worktrees.detached_at": "Detached at {hash}",
  "settings.worktrees.sessions_using_one":
      "{count} session using this worktree is",
  "settings.worktrees.sessions_using_other":
      "{count} sessions using this worktree are",
  "settings.worktrees.sessions_in_one": "{count} session in this worktree",
  "settings.worktrees.sessions_in_other": "{count} sessions in this worktree",
  "settings.worktrees.missing": "Missing folder",
  "settings.worktrees.status_unavailable": "Status unavailable",
  "settings.worktrees.dirty": "Uncommitted changes",
  "settings.worktrees.clean": "Clean",
  "settings.worktrees.unpushed_one":
      "{count} commit is not on a remote. It stays on the branch.",
  "settings.worktrees.unpushed_other":
      "{count} commits are not on a remote. They stay on the branch.",
  "settings.worktrees.unpushed_one_short": "{count} commit",
  "settings.worktrees.unpushed_other_short": "{count} commits",
  "settings.worktrees.unpublished_one": "{count} unpublished commit",
  "settings.worktrees.unpublished_other": "{count} unpublished commits",
  "settings.worktrees.locked": "Locked",
  "settings.worktrees.reveal_aria": "Reveal {name}",
  "settings.worktrees.reveal_title": "Reveal folder",
  "settings.worktrees.reveal_worktree": "worktree",
  "settings.worktrees.delete_aria": "Delete {name}",
  "settings.worktrees.delete_title": "Delete worktree",
  "settings.worktrees.created_in": "New worktrees are created in {path}.",
  "settings.worktrees.error_sessions_kept":
      "Sessions still use this worktree and could not be deleted.",
  "settings.worktrees.error_sessions_partial":
      "Some sessions could not be deleted, so the worktree was kept.",
  "settings.worktrees.error_partial_deleted":
      "The sessions were deleted, but the worktree was kept. {error}",
  "settings.worktrees.create_title": "Create worktree",
  "settings.worktrees.create_intro":
      "An independent working copy of {path}. Existing uncommitted changes stay in their current working copy.",
  "settings.worktrees.branch_label": "Branch",
  "settings.worktrees.branch_type": "Branch type",
  "settings.worktrees.branch_new": "Create a new branch",
  "settings.worktrees.branch_existing": "Use an existing local branch",
  "settings.worktrees.branch_search": "Search options…",
  "settings.worktrees.existing_label": "Existing branch",
  "settings.worktrees.new_name": "New branch name",
  "settings.worktrees.choose_branch": "Choose a branch…",
  "settings.worktrees.no_branches": "No matching local branches",
  "settings.worktrees.new_placeholder": "feature/my-task",
  "settings.worktrees.start_from": "Start from",
  "settings.worktrees.base_head": "Current commit{current}",
  "settings.worktrees.search_options": "Search options…",
  "settings.worktrees.search_local": "Search local branches…",
  "settings.worktrees.search_refs": "Search branches and refs…",
  "settings.worktrees.created_in_root": "Created in {path}",
  "settings.worktrees.cancel": "Cancel",
  "settings.worktrees.delete_title_confirm": "Delete worktree?",
  "settings.worktrees.delete_body":
      "This permanently deletes the working copy and everything inside it.",
  "settings.worktrees.delete_with_session": "Delete worktree and session",
  "settings.worktrees.delete_with_sessions": "Delete worktree and sessions",
  "settings.worktrees.sessions_kept":
      "kept. Select a branch or worktree to continue them.",
  "settings.worktrees.sessions_deleted": "permanently deleted.",
  "settings.worktrees.dirty_discarded":
      "All uncommitted and untracked changes here are discarded.",
  "settings.worktrees.unchecked_discarded":
      "Changes could not be checked. Anything uncommitted here is discarded.",
  "settings.worktrees.branch_kept": "branch and its commits are kept.",
  "settings.worktrees.branch_kept_prefix": "The",
  "settings.worktrees.branch_kept_bare": "The branch is kept.",
  "settings.worktrees.unpushed_kept":
      "not on a remote. They stay on the branch.",
  "settings.worktrees.delete_sessions_label": "Also delete associated sessions",
  "settings.worktrees.picker_choose": "Choose working copy",
  "settings.worktrees.picker_continue":
      "Select a branch or worktree to continue this session",
  "settings.worktrees.picker_working_copy": "Working copy: {path}",
  "settings.worktrees.picker_loading": "Loading working copies…",
  "settings.worktrees.picker_unavailable": "Worktree unavailable",
  "settings.worktrees.picker_no_repo": "No repo",
  "settings.worktrees.picker_loading_short": "Loading…",
  "settings.worktrees.picker_detached": "detached {ref}",
  "settings.worktrees.picker_detached_row": "Detached {hash}",
  "settings.providers.default.title": "Agents",
  "settings.providers.default.description":
      "KernelCode runs OpenCode. Choose the default agent; its model is set under Agent CLIs.",
  "settings.providers.default.project_description":
      "Choose the default agent for {project}; each agent's model is set under Agent CLIs.",
  "settings.providers.default.current": "Current: {harness}",
  "settings.providers.default.badge": "Default",
  "settings.providers.default.hidden": "Hidden from the model picker",
  "settings.providers.default.model": "Agent model",
  "settings.providers.default.existing_hint":
      "The default agent's model applies to new conversations. Existing sessions keep the model they were created with.",
  "settings.providers.group.title": "Agent CLIs",
  "settings.providers.group.description":
      "A provider is listed as installed once its CLI is found on your PATH or at a configured path. The chosen model applies to new conversations when this agent is the default. CLI paths are global for KernelCode and apply to every project.",
  "settings.providers.binary.too_old":
      "OpenCode v{version} is too old. Upgrade to v{minimum} or newer.",
  "settings.providers.scope.global": "Global",
  "settings.providers.scope.selector": "Provider defaults scope",
  "settings.providers.group.project_description":
      "These defaults apply to {project} only. CLI paths remain global for KernelCode.",
  "settings.providers.advanced.title": "Advanced",
  "settings.providers.new_layout": "New layout",
  "settings.providers.new_layout.description":
      "Use the redesigned sidebar, project switcher, workspace tabs and right panel. Turn off to return to the classic layout.",
  "settings.providers.usage.title": "Usage and privacy",
  "settings.providers.usage.account.label": "OpenCode account",
  "settings.providers.usage.account.description":
      "The active account OpenCode uses on this computer.",
  "settings.providers.usage.account.reveal": "Reveal email",
  "settings.providers.usage.account.hide": "Hide email",
  "settings.providers.usage.mask_emails.label": "Mask account emails",
  "settings.providers.usage.mask_emails.description":
      "Blur the OpenCode account email in Settings and the usage popover until you click it, so it stays out of screenshots.",
  "settings.providers.row.hidden_globally": "Hidden globally",
  "settings.providers.row.model_available_one": "{count} model available.",
  "settings.providers.binary_ui.details_aria": "Show {provider} CLI details",
  "settings.providers.binary_ui.details_restart_aria":
      "Show {provider} CLI details, restart required",
  "settings.providers.binary_ui.path_title": "{provider} CLI path",
  "settings.providers.binary_ui.restart_suffix": " — restart required",
  "settings.providers.binary_ui.details": "{provider} CLI details",
  "settings.providers.binary_ui.global_path": "Global path",
  "settings.providers.binary_ui.restart_required": "Restart required",
  "settings.providers.binary_ui.auto_detected": "Auto-detected",
  "settings.providers.binary_ui.cli_path": "CLI path",
  "settings.providers.binary_ui.auto_path_placeholder": "Auto-detected path",
  "settings.providers.binary_ui.hint":
      "Enter the absolute path to the CLI executable. Changes apply after restarting KernelCode.",
  "settings.providers.binary_ui.save_failed": "Could not save the binary path.",
  "settings.providers.binary_ui.use_auto": "Use auto-detected path",
  "settings.providers.binary_ui.save_path": "Save path",
  "settings.providers.binary_ui.unresolved": "CLI could not be resolved",
  "settings.providers.binary_ui.checking": "Checking the selected CLI…",
  "settings.providers.binary_ui.retry_version": "Retry to check this CLI",
  "settings.providers.binary_ui.needs_attention": "Needs attention",
  "settings.providers.binary_ui.checking_version": "Checking version…",
  "settings.providers.binary_ui.reveal_failed":
      "Could not open the CLI location: {reason}",
  "settings.providers.binary_ui.retry_configured": "Retry configured path",
  "settings.providers.binary_ui.retry_configured_aria":
      "Retry {provider} configured path",
  "settings.providers.binary_ui.retry_auto": "Retry auto-detect",
  "settings.providers.binary_ui.retry_auto_aria":
      "Retry {provider} auto-detect",
  "settings.providers.binary_ui.open_location": "Open location",
  "settings.providers.binary_ui.open_location_aria":
      "Open {provider} CLI location",
  "settings.providers.binary_ui.edit_path": "Edit path",
  "settings.providers.binary_ui.edit_path_aria": "Edit {provider} CLI path",
  "settings.providers.binary_ui.last_tested": "Last tested: v{version}",
  "settings.providers.binary_ui.service_checking":
      "Checking the background service…",
  "settings.providers.binary_ui.service_running": "Service running at {url}",
  "settings.providers.binary_ui.service_stopped":
      "Background service not running",
  "settings.providers.binary_ui.service_unknown":
      "Background service state unavailable",
  "settings.providers.binary_ui.service_health": "Health: {health}",
  "settings.providers.binary_ui.health.healthy": "healthy",
  "settings.providers.binary_ui.health.unreachable": "not responding",
  "settings.providers.binary_ui.health.unknown": "unknown",
  "settings.providers.binary_ui.server_version": "Server v{version}",
  "settings.providers.idle.label": "Keep idle agents ready",
  "settings.providers.idle.description":
      "A finished conversation keeps its agent CLI running for a few minutes, so a follow-up starts instantly. Each one can hold a few hundred MB of memory. Above this number, the one idle longest is stopped; it resumes on your next message after a short restart. Choose None on a machine short on memory.",
  "settings.providers.idle.none": "None",
  "settings.providers.row.models_available_other": "{count} models available.",
  "settings.providers.row.model_selector": "{harness} model",
  "settings.providers.row.use_default": "Use by default",
  "settings.providers.row.show_in_picker": "Show in picker",
  "settings.providers.row.show_in_picker_toggle":
      "Show {harness} in the model picker",
  "settings.providers.catalog.retry": "Try again",
  "settings.providers.catalog.reason.no-binary": "OpenCode CLI not found",
  "settings.providers.catalog.reason.unsupported-version":
      "OpenCode is too old for this host",
  "settings.providers.catalog.reason.models-empty":
      "OpenCode reported no models",
  "settings.providers.catalog.reason.parse-error":
      "OpenCode output could not be parsed",
  "settings.providers.catalog.reason.probe-failed":
      "OpenCode could not be reached",
  "settings.mcp.refresh": "Refresh",
  "settings.mcp.add": "Add MCP server",
  "settings.mcp.loading": "Checking servers…",
  "settings.mcp.empty": "No MCP servers configured for this provider.",
  "settings.mcp.scope.project": "Project",
  "settings.mcp.scope.user": "User",
  "settings.mcp.transport.local": "Local",
  "settings.mcp.transport.remote": "Remote",
  "settings.mcp.status.configured": "Configured",
  "settings.mcp.status.disabled": "Disabled",
  "settings.mcp.status.invalid": "Invalid",
  "settings.mcp.status.connected": "Connected",
  "settings.mcp.status.pending": "Connecting",
  "settings.mcp.status.failed": "Failed",
  "settings.mcp.status.needs_auth": "Sign-in required",
  "settings.mcp.show_config": "Show config",
  "settings.mcp.footer": "Sign in opens your browser when a server needs it.",
  "settings.mcp.add_title": "Add MCP server",
  "settings.mcp.add_description":
      "Paste a server configuration and choose where to add it.",
  "settings.mcp.add_scope": "Scope",
  "settings.mcp.add_name": "Name",
  "settings.mcp.add_name_hint": "(optional for an mcpServers block)",
  "settings.mcp.add_name_placeholder": "my-server",
  "settings.mcp.add_config": "JSON configuration",
  "settings.mcp.add_hint":
      "Paste one entry from an mcpServers block, or a single server object with a name above.",
  "settings.mcp.project_secret_warning":
      "This project config is written to the repository. Headers and environment variables can contain tokens, so they may be committed. Use User scope for secrets.",
  "settings.mcp.add_placeholder":
      '{"mcpServers":{"my-server":{"command":"npx","args":["-y","example-mcp"]}}}',
  "settings.mcp.add_submit": "Add server",
  "settings.mcp.add_busy": "Adding…",
  "settings.mcp.connections": "MCP connections",
  "settings.mcp.connections_description":
      "Servers configured for the selected project and your user account.",
  "settings.mcp.sign_in": "Sign in",
  "settings.mcp.add_provider_value": "Provider: {label}",
  "settings.mcp.problem.object": "Configuration must be a JSON object",
  "settings.mcp.servers.label": "MCP servers",
  "settings.connections.machines.label": "Your machines",
};
