//! File, attachment and image commands.
//!
//! The Git and GitHub command surface stays in the parent module; this module
//! owns operations on individual paths, from the editor round-trip to the
//! attachment and generated-image stores.
//!
//! This file is only the facade. `text` owns bounded reads and atomic writes,
//! `metadata` the editor and attachment probes, `assets` the attachment store,
//! generated images and project image reads, `tree` path creation, renaming,
//! copying and deletion, `desktop` the file-manager reveal, and `commands` the
//! nineteen Tauri entry points. The inline tests pin the attachment staging
//! and preview truncation.
//!
//! The re-exports keep the exact paths `fs::mod`, `commands::files` and `lib.rs`
//! already use, including the companion macros that `#[tauri::command]`
//! generates beside each function for `generate_handler!`.

mod assets;
mod commands;
mod desktop;
mod metadata;
mod text;
mod tree;

#[cfg(test)]
pub(crate) use assets::delete_generated_images_in;
pub(crate) use assets::delete_generated_images_sync;
#[cfg(test)]
pub(crate) use assets::write_attachment_sync;
#[allow(
    unused_imports,
    reason = "the fs tests import the attachment and image helpers through the facade"
)]
pub(crate) use assets::{
    is_streamable_video, read_project_image_sync, safe_attachment_name, save_png_image_sync,
};
pub use commands::*;
#[allow(
    unused_imports,
    reason = "the fs tests import the text helpers through the facade"
)]
pub(crate) use text::{
    read_binary_file_sync, read_file_base64_sync, read_text_file_sync, write_text_file_sync,
};
#[allow(
    unused_imports,
    reason = "the fs tests import the path helpers through the facade"
)]
pub(crate) use tree::{
    copy_path_sync, delete_path_sync, move_path_sync, rename_path_sync, split_stem_ext,
};
