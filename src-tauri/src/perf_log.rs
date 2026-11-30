//! Opt-in performance log for the UI measurements.
//!
//! Enabled only when the process starts with `KERNELCODE_PERF=1`. The
//! frontend sends one JSON object per line and the file lives at
//! `<app data>/perf.jsonl`. A normal session writes nothing.

use std::io::Write;
use std::time::Instant;

use crate::error::{AppError, AppResult};
use std::path::Path;

const MAX_LINE_BYTES: usize = 8 * 1024;
const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;

fn enabled() -> bool {
    std::env::var("KERNELCODE_PERF").as_deref() == Ok("1")
}

fn validate(line: &str) -> AppResult<()> {
    if line.len() > MAX_LINE_BYTES {
        return Err("performance line is too long".into());
    }
    if line.contains('\n') {
        return Err("performance line must be one line".into());
    }
    Ok(())
}

fn append(path: &Path, line: &str) -> AppResult<()> {
    {
        use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .mode(0o600)
            .open(path)
            .map_err(|error| error.to_string())?;
        writeln!(file, "{line}").map_err(|error| error.to_string())?;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))
            .map_err(|error| AppError::from(error.to_string()))
    }
}

/// Record one host-side boot step in the same log the frontend uses.
/// Kept behind `KERNELCODE_PERF=1`, like every other record.
pub(crate) fn record_step(app: &tauri::AppHandle, name: &str, started: Instant) {
    if !enabled() {
        return;
    }
    let Ok(dir) = crate::app_paths::data_dir(app) else {
        return;
    };
    let duration_ms = started.elapsed().as_secs_f64() * 1000.0;
    let line = format!(
        "{{\"name\":\"kernelcode:rust-{name}\",\"startTime\":0,\"durationMs\":{duration_ms:.1},\"detail\":null}}"
    );
    let _ = append(&dir.join("perf.jsonl"), &line);
}

#[tauri::command]
pub fn perf_enabled() -> bool {
    enabled()
}

#[tauri::command]
pub fn perf_record(app: tauri::AppHandle, line: String) -> AppResult<()> {
    if !enabled() {
        return Err("performance log is disabled".into());
    }
    validate(&line)?;
    let dir = crate::app_paths::data_dir(&app)?;
    let path = dir.join("perf.jsonl");
    if std::fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0) > MAX_FILE_BYTES {
        std::fs::remove_file(&path).map_err(|error| error.to_string())?;
    }

    append(&path, &line)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_multiline_and_oversized_lines() {
        assert!(validate("{\"name\":\"ok\"}").is_ok());
        assert!(validate("a\nb").is_err());
        assert!(validate(&"x".repeat(MAX_LINE_BYTES + 1)).is_err());
    }
}
