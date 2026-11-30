//! The desktop executable also provides a small, JSON-only control client.
//!
//! The surface is split by responsibility: `mode` owns the allowlists, `parse`
//! the argument grammar, `client` the socket exchange, `usage` the help text,
//! and `tests` pins their behavior. Only the entry points the binary calls are
//! re-exported here.

mod client;
mod mode;
mod parse;
#[cfg(test)]
mod tests;
mod usage;

pub use client::{run, run_app, run_notes};
pub use usage::{app_help, help, notes_help};
