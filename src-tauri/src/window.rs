//! Window lifecycle: creation, appearance, workspace visibility, and quitting.

mod appearance;
mod creation;
mod quit;
mod workspace;

pub(crate) use appearance::*;
pub(crate) use creation::*;
pub(crate) use quit::*;
pub(crate) use workspace::*;
