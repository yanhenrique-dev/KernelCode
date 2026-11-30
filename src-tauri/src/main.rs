fn main() {
    if let Some(code) = kernelcode_lib::ssh_askpass::maybe_run() {
        std::process::exit(code);
    }
    let command = std::env::args().nth(1);
    if command.as_deref() == Some("control") {
        std::process::exit(kernelcode_lib::control_cli::run(
            std::env::args().skip(2).collect(),
        ));
    }
    if command.as_deref() == Some("app") {
        std::process::exit(kernelcode_lib::control_cli::run_app(
            std::env::args().skip(2).collect(),
        ));
    }
    if command.as_deref() == Some("notes") {
        std::process::exit(kernelcode_lib::control_cli::run_notes(
            std::env::args().skip(2).collect(),
        ));
    }
    open_desktop_arguments();
    kernelcode_lib::run()
}

/// A `.desktop` entry substitutes `%U`/`%F` with URLs and file paths. Pass them
/// to the same default-app adapter used by the app's open-path command; the
/// CLI subcommands above and flags such as `--minimized` are left alone.
fn open_desktop_arguments() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    // `%U` and `%F` can expand to the same path; open it only once.
    let mut seen = std::collections::HashSet::new();
    for arg in &args {
        if !is_openable_arg(arg) || !seen.insert(arg.as_str()) {
            continue;
        }
        if let Err(error) = open::that(arg) {
            eprintln!("KernelCode: could not open {arg}: {error}");
        }
    }
}

fn is_openable_arg(arg: &str) -> bool {
    if arg.starts_with('-') {
        return false;
    }
    if arg.starts_with("http://") || arg.starts_with("https://") || arg.starts_with("file://") {
        return true;
    }
    let path = std::path::Path::new(arg);
    path.is_absolute() && path.exists()
}
