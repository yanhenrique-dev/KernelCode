use std::time::Instant;

use tauri::Manager;

mod app_paths;
mod appearance_profiles;
mod artifacts;
mod automations;
mod autostart;
mod azure_devops;
mod backend;
mod background_work;
mod chat_background;
mod chat_background_import;
mod chat_background_optimize;
mod checkpoint;
mod commands;
mod control;
pub mod control_cli;
#[cfg(target_os = "linux")]
mod desktop_integration;
mod discord_presence;
mod error;
mod events;
mod external_editor;
mod file_preview;
mod first_run;
mod fs;
mod fs_watch;
mod fs_watch_probe;
mod gitlab;
mod harness;
mod harness_updates;
mod html_frame;
mod inbox_media;
mod jira;
mod kde_blur;
mod legacy_plugins;
mod linear;
mod link_preview;
mod mcp;
mod menu;
mod mono;
mod mono_transcript;
mod notes;
mod notifications;
mod opencode_account;
mod opencode_paths;
mod pasteboard;
mod perf_log;
mod performance;
mod power;
mod project_logo;
mod pty;
mod reminders;
mod remote;
mod remote_ssh;
mod resources;
mod search;
mod session_store;
mod settings_file;
mod skills;
mod sound;
pub mod ssh_askpass;
mod tool_detail;
mod window;
mod window_transfer;
mod work_item_http;
mod worktree_lifecycle;
mod worktrees;

// Phase 1 seam: spawn / kill harness children per KernelCode thread.
// Adapters own the protocol; this host only supervises processes.

/// Project directory for new sessions — prefer cwd, else home.
#[tauri::command]
fn default_cwd() -> String {
    if let Ok(cwd) = std::env::current_dir() {
        return fs::path_to_js(&cwd);
    }
    dirs_home()
        .map(|home| fs::path_to_js(std::path::Path::new(&home)))
        .unwrap_or_else(|| "~".into())
}

#[tauri::command]
fn home_dir() -> String {
    dirs_home()
        .map(|home| fs::path_to_js(std::path::Path::new(&home)))
        .unwrap_or_else(|| "~".into())
}

pub(crate) struct PasswdIdentity {
    pub home: String,
    pub user: String,
    pub shell: String,
}

pub(crate) fn dirs_home() -> Option<String> {
    if let Some(home) = std::env::var_os("HOME") {
        let home = home.to_string_lossy().into_owned();
        if !home.is_empty() {
            return Some(home);
        }
    }
    passwd_identity().map(|id| id.home)
}

/// Launched .desktop entries always have a passwd entry, but fall back to the
/// passwd database anyway so harness CLIs still find `~/.fx` and the login
/// keyring even when HOME was scrubbed from the environment.
pub(crate) fn passwd_identity() -> Option<PasswdIdentity> {
    // SAFETY: `getuid` takes no arguments and returns a scalar; no memory is dereferenced.
    let uid = unsafe { libc::getuid() };
    let mut buf = vec![0u8; 4096];
    // SAFETY: All-zero is a valid `passwd` representation; fields are read only after a successful lookup.
    let mut pwd = unsafe { std::mem::zeroed::<libc::passwd>() };
    let mut result = std::ptr::null_mut::<libc::passwd>();
    // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
    let rc = unsafe {
        libc::getpwuid_r(
            uid,
            &mut pwd,
            buf.as_mut_ptr() as *mut libc::c_char,
            buf.len(),
            &mut result,
        )
    };
    if rc != 0 || result.is_null() {
        return None;
    }
    // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
    unsafe {
        let user = std::ffi::CStr::from_ptr(pwd.pw_name)
            .to_string_lossy()
            .into_owned();
        let home = std::ffi::CStr::from_ptr(pwd.pw_dir)
            .to_string_lossy()
            .into_owned();
        let shell = std::ffi::CStr::from_ptr(pwd.pw_shell)
            .to_string_lossy()
            .into_owned();
        if user.is_empty() || home.is_empty() {
            return None;
        }
        Some(PasswdIdentity { home, user, shell })
    }
}

// Async so the window is built off the main thread, keeping input responsive
// during webview startup.
#[tauri::command]
async fn open_new_window(app: tauri::AppHandle) -> crate::error::AppResult<()> {
    window::open_new_window(&app)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Before GTK or WebKit start a thread: pin the graphics backend.
    backend::apply_boot_env();
    performance::apply_boot_env();
    let context = tauri::generate_context!();
    if backend::is_wayland() {
        // GTK3 builds the Wayland app id from the program name, not from the
        // GtkApplication id, so set it before GTK starts.
        gtk::glib::set_prgname(Some(&*context.config().identifier));
    }
    let builder = tauri::Builder::default();
    let app = builder
        // Registered first so the second instance exits before anything else
        // runs; the callback only fires in the process that won the name.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // The main window may have been closed while other workspace
            // windows stayed open, and a hidden window must come back rather
            // than just take focus.
            let _ = window::show_hidden_or_open_new(app);
        }))
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(backend::window_state_flags(backend::is_wayland()))
                .build(),
        )
        .register_uri_scheme_protocol(artifacts::HTML_SCHEME, |ctx, request| {
            artifacts::serve_html(ctx.app_handle(), &request)
        })
        .register_uri_scheme_protocol(file_preview::SCHEME, |ctx, request| {
            file_preview::serve(ctx.app_handle(), &request)
        })
        .manage(file_preview::FilePreviews::default())
        .manage(session_store::WorkspaceSnapshots::default())
        .manage(harness::HarnessHost::new())
        .manage(harness::OpenCodeServiceAuth::default())
        .manage(pty::PtyHost::new())
        .manage(fs_watch::FsWatchHost::default())
        .manage(remote::RemoteConnections::default())
        .manage(window_transfer::WindowTransferState::new())
        .manage(discord_presence::DiscordPresence::default())
        .setup(|app| {
            let handle = app.handle();
            let record = |name: &str, started: Instant| {
                perf_log::record_step(handle, name, started);
            };
            let setup_started = Instant::now();

            let step = Instant::now();
            first_run::ensure_desktop_folder(app.handle());
            record("first-run", step);

            let step = Instant::now();
            harness::warm_login_shell_path();
            harness::reap_orphaned_harness_processes();
            record("harness-prereq", step);

            let step = Instant::now();
            session_store::init(app.handle())?;
            record("session-store", step);

            let step = Instant::now();
            legacy_plugins::remove_legacy_plugins(app.handle());
            record("legacy-plugins", step);

            let step = Instant::now();
            session_store::prune_window_snapshots(app.handle());
            record("snapshot-prune", step);

            let step = Instant::now();
            control::init(app.handle())?;
            record("control", step);

            let step = Instant::now();
            reminders::init(app.handle());
            record("reminders", step);

            #[cfg(target_os = "linux")]
            {
                let step = Instant::now();
                desktop_integration::init();
                record("desktop-integration", step);
            }

            let step = Instant::now();
            notifications::warm_icon_cache(app.handle());
            record("icon-cache", step);

            let step = Instant::now();
            power::init(app.handle());
            record("power", step);

            let step = Instant::now();
            if let Some(presence) = app.try_state::<discord_presence::DiscordPresence>() {
                presence.init(app.handle());
            }
            record("discord-presence", step);

            let step = Instant::now();
            checkpoint::init(app.handle())?;
            record("checkpoint", step);

            let step = Instant::now();
            menu::install(app.handle())?;
            record("menu", step);

            let step = Instant::now();
            fs_watch_probe::install(app.handle());
            record("fs-watch-probe", step);

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_decorations(false);
                let _ = window.set_shadow(true);
                // An autostart entry may ask for a background start. Hiding
                // before the event loop keeps the login session from flashing
                // a window the user asked not to see.
                if window::launched_minimized() {
                    let _ = window.hide();
                }
            }
            record("setup-total", setup_started);
            Ok(())
        })
        .on_menu_event(|app, event| {
            menu::dispatch(app, event.id().as_ref());
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::autostart_status,
            commands::system::autostart_set,
            commands::remote::remote_machines,
            commands::remote::remote_connect,
            commands::remote::remote_disconnect,
            commands::remote::remote_request,
            commands::remote::remote_ssh_begin,
            commands::remote::remote_ssh_reconnect,
            commands::remote::remote_ssh_poll,
            commands::remote::remote_ssh_answer,
            commands::remote::remote_ssh_cancel,
            commands::remote::control_enable,
            commands::remote::control_disable,
            commands::remote::notes_access_enable,
            commands::remote::notes_access_disable,
            commands::remote::control_reply,
            commands::remote::control_save,
            commands::remote::control_load,
            commands::remote::control_scopes,
            commands::remote::control_write_path,
            commands::remote::control_attach_worker,
            commands::remote::control_authorize_turn,
            commands::remote::control_turn_finished,
            commands::remote::app_cli_path,
            default_cwd,
            home_dir,
            commands::system::perf_enabled,
            commands::system::perf_record,
            commands::system::fs_watch,
            commands::system::fs_watch_add,
            commands::system::fs_watch_stop,
            commands::system::notification_permission,
            commands::system::request_notification_permission,
            commands::system::show_notification,
            commands::system::play_cue,
            commands::system::power_prefs,
            commands::system::set_power_prefs,
            commands::system::set_active_turns,
            commands::system::discord_presence_set,
            commands::system::discord_presence_status,
            commands::system::reminder_list,
            commands::system::reminder_set,
            commands::system::reminder_clear,
            commands::system::reminder_configure,
            commands::system::reminder_take_open,
            commands::system::reminder_register_window,
            commands::system::reminder_open,
            commands::system::automations_list,
            commands::system::automations_upsert,
            commands::system::automations_delete,
            commands::system::automation_runs_list,
            commands::system::automation_runs_recover,
            commands::system::automation_run_now,
            commands::system::automations_claim_due,
            commands::system::automations_claim_event,
            commands::system::automation_run_update,
            commands::system::list_external_editors,
            commands::system::open_in_external_editor,
            commands::files::resolve_project_location,
            commands::files::open_path_with_default_app,
            commands::files::open_url_system,
            commands::files::list_dir,
            commands::files::list_project_files,
            commands::source_control::git_diff_stats,
            commands::source_control::git_diff_index,
            commands::source_control::git_diff_files,
            commands::source_control::git_file_diff,
            commands::source_control::git_history,
            commands::source_control::git_commit_files,
            commands::source_control::git_commit_file_diff,
            commands::source_control::git_stage_file,
            commands::source_control::git_stage_contents,
            commands::source_control::git_unstage_file,
            commands::source_control::git_discard_file,
            commands::source_control::git_discard_all,
            commands::source_control::git_stage_all,
            commands::source_control::git_unstage_all,
            commands::source_control::git_commit,
            commands::source_control::git_locate_files,
            commands::source_control::git_head_message,
            commands::source_control::git_staged_context,
            commands::source_control::git_push,
            commands::source_control::git_pull,
            commands::source_control::git_sync,
            commands::source_control::git_range_context,
            commands::source_control::git_pr_status,
            commands::source_control::git_pr_create,
            commands::source_control::git_github_status,
            commands::source_control::git_github_repo,
            commands::source_control::git_github_repositories,
            commands::source_control::git_github_repo_permission,
            commands::source_control::git_github_work_item,
            commands::source_control::git_github_work_items,
            commands::source_control::git_github_work_item_details,
            commands::source_control::git_github_work_item_thread,
            commands::source_control::git_github_work_item_comment,
            commands::source_control::git_github_pr_action,
            commands::source_control::git_github_pr_diff,
            commands::source_control::git_github_pr_checks,
            commands::source_control::git_github_check_details,
            commands::files::fetch_inbox_media,
            commands::source_control::gitlab_status,
            commands::source_control::gitlab_set_config,
            commands::source_control::gitlab_repo,
            commands::source_control::gitlab_list_work_items,
            commands::source_control::gitlab_list_todos,
            commands::source_control::gitlab_work_item_details,
            commands::source_control::gitlab_work_item_thread,
            commands::source_control::gitlab_work_item_comment,
            commands::source_control::gitlab_mr_diff,
            commands::source_control::azure_devops_status,
            commands::source_control::azure_devops_set_config,
            commands::source_control::azure_devops_repo,
            commands::source_control::azure_devops_list_work_items,
            commands::source_control::azure_devops_list_todos,
            commands::source_control::azure_devops_work_item_details,
            commands::source_control::azure_devops_work_item_thread,
            commands::source_control::azure_devops_work_item_comment,
            commands::source_control::azure_devops_mr_diff,
            commands::source_control::linear_status,
            commands::source_control::linear_set_token,
            commands::source_control::linear_list_teams,
            commands::source_control::linear_list_issues,
            commands::source_control::linear_issue_details,
            commands::source_control::linear_issue_thread,
            commands::source_control::linear_issue_comment,
            commands::source_control::jira_status,
            commands::source_control::jira_set_config,
            commands::source_control::jira_list_projects,
            commands::source_control::jira_list_issues,
            commands::source_control::jira_issue_details,
            commands::source_control::jira_issue_thread,
            commands::source_control::jira_issue_comment,
            commands::files::fetch_link_preview,
            commands::source_control::git_branches,
            commands::source_control::git_checkout,
            commands::source_control::git_create_branch,
            commands::source_control::git_stash,
            commands::source_control::git_worktrees,
            commands::source_control::git_worktree_create,
            commands::source_control::git_orchestration_worktree_create,
            commands::source_control::git_worktree_rename_branch,
            commands::source_control::git_worktree_check_remove,
            commands::source_control::git_worktree_remove,
            commands::source_control::git_orchestration_worktree_remove,
            commands::source_control::git_orchestration_branch_remove,
            commands::files::create_path,
            commands::files::rename_path,
            commands::files::delete_path,
            commands::files::copy_path,
            commands::files::move_path,
            commands::files::reveal_path,
            commands::files::clipboard_file_paths,
            commands::files::clipboard_image,
            commands::files::read_file_preview,
            commands::files::stat_files,
            commands::files::inspect_paths,
            commands::files::read_file_base64,
            commands::files::read_binary_file,
            commands::files::read_project_image,
            commands::files::allow_video_stream,
            commands::files::write_attachment,
            commands::files::read_text_file,
            commands::files::write_text_file,
            commands::files::save_png_image,
            commands::system::performance_prefs,
            commands::system::performance_applied_env,
            commands::system::render_host_info,
            commands::system::set_performance_prefs,
            commands::sessions::list_skills,
            commands::sessions::search_project,
            commands::sessions::cancel_project_search,
            commands::harness::opencode_account,
            commands::harness::harness_resolve_opencode,
            commands::harness::harness_resolve_configured,
            commands::harness::harness_runtime_binary_paths,
            commands::harness::mcp_discover,
            commands::harness::mcp_add,
            commands::harness::mcp_provider_login,
            commands::harness::harness_spawn,
            commands::harness::harness_write,
            commands::harness::harness_kill,
            commands::harness::harness_kill_all,
            commands::harness::harness_http,
            commands::harness::harness_bind_opencode_service,
            commands::harness::harness_sse_open,
            commands::harness::harness_sse_close,
            commands::harness::harness_exec,
            commands::harness::harness_latest_version,
            commands::harness::harness_update_check_claim,
            commands::harness::harness_update,
            commands::terminal::pty_spawn,
            commands::terminal::pty_write,
            commands::terminal::pty_resize,
            commands::terminal::pty_status,
            commands::terminal::pty_kill,
            commands::sessions::session_upsert,
            commands::sessions::session_list_by_project,
            commands::sessions::session_rebase_project,
            commands::sessions::session_list_linked,
            commands::sessions::session_search,
            commands::sessions::cancel_session_search,
            commands::sessions::session_get,
            commands::sessions::session_tool_detail,
            commands::sessions::mono_session_get,
            commands::sessions::mono_session_page,
            commands::sessions::mono_session_upsert,
            commands::sessions::mono_session_find,
            commands::sessions::session_delete,
            commands::sessions::session_set_archived,
            commands::sessions::session_set_pinned,
            commands::sessions::session_set_linked_work_item,
            commands::sessions::session_set_in_flight,
            commands::sessions::session_list_in_flight,
            commands::sessions::session_take_in_flight,
            commands::sessions::workspace_set_snapshot,
            commands::sessions::workspace_get_snapshot,
            commands::sessions::notes_list,
            commands::sessions::notes_get,
            commands::sessions::notes_agent_list,
            commands::sessions::notes_agent_read,
            commands::sessions::notes_upsert,
            commands::sessions::artifacts_list,
            commands::sessions::artifacts_get,
            commands::sessions::artifacts_upsert,
            commands::sessions::artifacts_delete,
            commands::files::file_preview_prepare,
            commands::files::file_preview_release,
            commands::sessions::notes_delete,
            commands::sessions::notes_save_image,
            commands::sessions::notes_image_path,
            commands::sessions::mono_load,
            commands::sessions::mono_read,
            commands::sessions::mono_save,
            commands::sessions::session_checkpoint_ensure,
            commands::sessions::session_checkpoint_begin_turn,
            commands::sessions::session_checkpoint_finish_turn,
            commands::sessions::session_checkpoint_prepare,
            commands::sessions::session_checkpoint_capture,
            commands::sessions::session_checkpoint_status,
            commands::sessions::session_checkpoint_apply,
            commands::sessions::session_checkpoint_cleanup_safe,
            commands::sessions::session_checkpoint_forget,
            commands::sessions::session_checkpoint_file_diff,
            commands::sessions::session_checkpoint_undo,
            commands::sessions::session_checkpoint_keep,
            open_new_window,
            commands::system::hide_window,
            commands::system::destroy_window,
            commands::system::quit_poll_reply,
            commands::system::quit_decision,
            commands::system::quit_ready,
            commands::system::set_window_glass_enabled,
            commands::system::set_window_background_blur,
            commands::system::stage_window_transfer,
            commands::system::take_window_transfer,
            commands::files::save_chat_background,
            commands::files::save_chat_background_bytes,
            commands::files::validate_chat_background,
            commands::files::collect_chat_backgrounds,
            commands::system::resource_usage,
            commands::system::resource_processes,
            commands::system::resource_consumers,
            commands::system::resource_stop_tool,
            commands::files::remove_chat_background,
            commands::files::save_project_chat_background,
            commands::files::remove_project_chat_background,
            commands::files::save_profile_background_bytes,
            commands::files::save_appearance_profile,
            commands::files::load_appearance_profile,
            commands::files::save_project_logo,
            commands::files::remove_project_logo,
            commands::files::forget_logo_file,
        ])
        .build(context);

    // A failed setup (an unreadable session database, for example) must reach
    // the user as a message, not a panic with no context.
    let app = match app {
        Ok(app) => app,
        Err(error) => {
            eprintln!("KernelCode: could not start: {error}");
            std::process::exit(1);
        }
    };

    app.run(|handle, event| match event {
        tauri::RunEvent::Ready => {
            window::ensure_launch_window_visible(handle);
        }
        tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::Destroyed,
            ..
        } => {
            window::forget_quit_window(handle, &label);
            session_store::forget_window(handle, &label);
            fs_watch::forget_window(handle, &label);
            #[cfg(target_os = "linux")]
            kde_blur::forget(&label);
            let other_window = window::workspace_windows(handle)
                .iter()
                .any(|window| window.label() != label);
            control::window_closed(handle, &label);
            power::window_closed(handle, &label);
            if !other_window {
                reap_harness_children(handle);
            }
        }
        tauri::RunEvent::ExitRequested { api, code, .. } => {
            // `request_restart` sets this code before it emits the event. The
            // interactive coordinator would cancel the updater's relaunch and
            // leave the restart flag latched for the next ordinary quit.
            if code == Some(tauri::RESTART_EXIT_CODE) {
                return;
            }
            if window::allow_exit() {
                return;
            }
            api.prevent_exit();
            // Last window destroyed (red button). Linux has no dock, so the
            // last close is a quit.
            window::request_quit(handle);
        }
        tauri::RunEvent::Exit => {
            handle.state::<remote::RemoteConnections>().shutdown();
            reap_harness_children(handle);
        }
        _ => {}
    });
}

fn reap_harness_children(handle: &tauri::AppHandle) {
    if let Some(host) = handle.try_state::<harness::HarnessHost>() {
        host.kill_all();
    }
    if let Some(host) = handle.try_state::<pty::PtyHost>() {
        host.kill_all();
    }
}
