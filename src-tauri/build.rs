fn main() {
    // `tauri-build` watches only the icons listed in `tauri.conf.json`; the notification
    // icons are embedded with `include_bytes!` and are not in that list. Watch the whole
    // directory so adding or replacing any icon invalidates the build script output.
    println!("cargo:rerun-if-changed=icons");
    // `tauri-build` emits `rerun-if-env-changed=TAURI_CONFIG` itself, but this variable
    // also changes its generated output and is not watched by the dependency.
    println!("cargo:rerun-if-env-changed=TAURI_ANDROID_PROJECT_PATH");
    tauri_build::build()
}
