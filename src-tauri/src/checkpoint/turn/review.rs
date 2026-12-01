//! Durable `turn-review.json` metadata reads and atomic writes.

use std::io::Write;
use std::path::Path;

use serde::Serialize;

use crate::error::{AppError, AppResult};

use super::model::TurnReview;

pub(super) fn read_review(dir: &Path) -> AppResult<Option<TurnReview>> {
    match std::fs::read(dir.join("turn-review.json")) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map(Some)
            .map_err(AppError::from),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string().into()),
    }
}

pub(super) fn write_review(dir: &Path, review: &TurnReview) -> AppResult<()> {
    write_json(&dir.join("turn-review.json"), review)
}

pub(super) fn write_json(path: &Path, value: &impl Serialize) -> AppResult<()> {
    let parent = path.parent().ok_or("Invalid checkpoint metadata path")?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    // A unique temp name avoids colliding with a real checkpoint file whose
    // name happens to end in `.tmp`, and with a concurrent writer.
    let name = path.file_name().ok_or("Invalid checkpoint metadata path")?;
    let mut tmp_name = std::ffi::OsString::from(name);
    tmp_name.push(format!(".kc-tmp-{}", uuid::Uuid::new_v4()));
    let tmp = parent.join(tmp_name);
    let bytes = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    let result: AppResult<()> = (|| {
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|e| e.to_string())?;
        file.write_all(&bytes).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        drop(file);
        std::fs::rename(&tmp, path).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        std::fs::File::open(parent)
            .and_then(|dir| dir.sync_all())
            .map_err(|e| e.to_string())?;
        Ok(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}
