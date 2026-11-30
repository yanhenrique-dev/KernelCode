//! Harness host: provider CLI resolution, process lifecycle, and streaming.
//!
//! This file is only the facade. `model` owns the event payloads, `stream`
//! the bounded line reader and output batcher, `host` the live child and SSE
//! registry, `process` the process-group reaping, `resolve` the binary and
//! environment lookup, `exec`/`http`/`mcp`/`supervise` the command surfaces,
//! and the test modules pin their behavior.
//!
//! The re-exports keep the exact paths `commands::harness`, `lib.rs`, and the
//! sibling modules already use, including the companion macros that
//! `#[tauri::command]` generates beside each function for `generate_handler!`.

use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::process::{ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, State};

use crate::dirs_home;
use crate::error::{AppError, AppResult};
use crate::fs::expand_home;
use crate::passwd_identity;

use crate::events::{
    HARNESS_EXIT as EXIT_EVENT, HARNESS_SSE as SSE_EVENT, HARNESS_SSE_END as SSE_END_EVENT,
    HARNESS_STDERR as STDERR_EVENT, HARNESS_STDOUT as STDOUT_EVENT,
};

mod exec;
mod host;
mod http;
mod mcp;
mod model;
mod process;
mod resolve;
mod stream;
mod supervise;

#[cfg(test)]
mod output_batcher_tests;
#[cfg(all(test, unix))]
mod tests;

pub(crate) use exec::*;
pub(crate) use host::*;
pub(crate) use http::*;
pub(crate) use mcp::*;
pub(crate) use model::*;
pub(crate) use process::*;
pub(crate) use resolve::*;
pub(crate) use stream::*;
pub(crate) use supervise::*;
