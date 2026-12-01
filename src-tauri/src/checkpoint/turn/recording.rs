//! Turn lifecycle: baseline capture, completion, edit attribution and the
//! repair path for interrupted or orphaned recordings.

use std::collections::{BTreeSet, HashSet};
use std::path::{Path, PathBuf};

use crate::error::AppResult;
use crate::fs::path_to_js;

use super::super::{project_root, validate_id, CheckpointStore};
use super::git::{capture_workspace, current_head, run_git, valid_oid};
use super::model::{RecordedTurn, SavedTurn, TurnReview};
use super::paths::{completed_turn, resolve_edit_path, turn_ref};
use super::review::{read_review, write_json, write_review};
use super::snapshot::changes;

impl CheckpointStore {
    pub(in crate::checkpoint) fn begin_turn(
        &self,
        session_id: &str,
        cwd: &str,
        id: &str,
    ) -> AppResult<()> {
        // `id` becomes both a ref component and a file name below. It is
        // validated at the command boundary, but check it here too so a
        // malformed value can never escape the checkpoint directory.
        validate_id(id, "turn")?;
        let root = std::fs::canonicalize(project_root(cwd)?).map_err(|e| e.to_string())?;
        let discovered = run_git(&root, &["rev-parse", "--show-toplevel"]);
        if let Err(error) = &discovered {
            if error.to_string().contains("not a git repository")
                && read_review(&self.session_dir(session_id))?.is_none()
            {
                // Preserve structured-edit review for folders without Git.
                return self.ensure(session_id, cwd);
            }
        }
        let dir = self.session_dir(session_id);
        let mut review = read_review(&dir)?
            .filter(|saved| saved.cwd == path_to_js(&root))
            .unwrap_or(TurnReview {
                cwd: path_to_js(&root),
                repo: String::new(),
                active: None,
                latest: None,
            });
        let pending = review
            .active
            .clone()
            .filter(|turn| turn.before.is_some() && turn.error.is_none());
        if let Some(pending) = &pending {
            // A reload can interrupt checkpoint completion after the provider
            // already wrote files. Continue from that original boundary.
            self.finish_turn(session_id, cwd, &pending.id)?;
            review = read_review(&dir)?.ok_or("Missing continued turn review")?;
        }
        let mut turn = RecordedTurn {
            id: id.into(),
            before: pending.as_ref().and_then(|turn| turn.before.clone()),
            after: None,
            head: pending
                .as_ref()
                .map(|turn| turn.head.clone())
                .unwrap_or_else(|| current_head(&root)),
            shared: pending.as_ref().is_some_and(|turn| turn.shared),
            error: None,
            dismissed: BTreeSet::new(),
            edited: pending
                .as_ref()
                .map(|turn| turn.edited.clone())
                .unwrap_or_default(),
        };
        // Publish the pending state first. A failed baseline must not leave the
        // previous turn's card underneath the new response.
        review.active = Some(turn.clone());
        write_review(&dir, &review)?;
        let capture = (|| {
            review.repo = String::from_utf8(discovered?)
                .map_err(|e| e.to_string())?
                .trim_end_matches(['\r', '\n'])
                .to_string();
            // Shared checkouts can include another session's writes. Keep the
            // recorded diff exact, but never offer to restore those turns.
            for (other_dir, mut other) in self.active_turns(&root, session_id)? {
                turn.shared = true;
                if let Some(active) = other.active.as_mut() {
                    active.shared = true;
                }
                write_review(&other_dir, &other)?;
            }
            let reference = turn_ref(session_id, id, "before");
            if let Some(before) = &turn.before {
                if !valid_oid(before) {
                    return Err("Invalid checkpoint object id".into());
                }
                run_git(&root, &["update-ref", &reference, before])?;
                Ok(before.clone())
            } else {
                capture_workspace(&root, &reference)
            }
        })();
        match capture {
            Ok(oid) => turn.before = Some(oid),
            Err(error) => turn.error = Some(error.to_string()),
        }
        review.active = Some(turn.clone());
        write_review(&dir, &review)?;
        match turn.error {
            Some(error) => Err(error.into()),
            None => Ok(()),
        }
    }

    pub(in crate::checkpoint) fn finish_turn(
        &self,
        session_id: &str,
        cwd: &str,
        id: &str,
    ) -> AppResult<()> {
        // This id can come from a persisted review that may have been edited
        // on disk. Validate before using it as a file name or a Git ref.
        validate_id(id, "turn")?;
        let dir = self.session_dir(session_id);
        let Some(mut review) = self.matching_turn_review(session_id, cwd)? else {
            return Ok(());
        };
        let Some(mut turn) = review.active.take().filter(|turn| turn.id == id) else {
            return Ok(());
        };
        if turn.before.is_some() {
            match capture_workspace(Path::new(&review.cwd), &turn_ref(session_id, id, "after")) {
                Ok(oid) => turn.after = Some(oid),
                Err(error) => turn.error = Some(error.to_string()),
            }
        }
        let error = turn.error.clone();
        write_json(
            &dir.join("turns").join(format!("{id}.json")),
            &SavedTurn {
                cwd: review.cwd.clone(),
                repo: review.repo.clone(),
                turn: turn.clone(),
            },
        )?;
        review.latest = Some(turn);
        write_review(&dir, &review)?;
        match error {
            Some(error) => Err(error.into()),
            None => Ok(()),
        }
    }

    pub(in crate::checkpoint) fn has_turn_review(
        &self,
        session_id: &str,
        cwd: &str,
    ) -> AppResult<bool> {
        Ok(self.matching_turn_review(session_id, cwd)?.is_some())
    }

    pub(in crate::checkpoint) fn capture_turn_paths(
        &self,
        session_id: &str,
        cwd: &str,
        paths: &[String],
    ) -> AppResult<bool> {
        let Some(mut review) = self.matching_turn_review(session_id, cwd)? else {
            return Ok(false);
        };
        let Some(active) = review.active.as_mut() else {
            // Late tool events must not change the last completed turn.
            return Ok(true);
        };
        let workspace = project_root(cwd)?;
        let mut dirty = false;
        for path in paths {
            if let Ok(relative) = resolve_edit_path(&workspace, Path::new(&review.cwd), path) {
                dirty |= active.edited.insert(relative);
            }
        }
        if dirty {
            write_review(&self.session_dir(session_id), &review)?;
        }
        Ok(true)
    }

    /// Repair the interrupted-turn state left by versions that replaced its
    /// baseline on Continue. Only transcript-confirmed edits can be recovered.
    pub(in crate::checkpoint) fn recover_orphaned_turn(
        &self,
        session_id: &str,
        cwd: &str,
        paths: &[String],
    ) -> AppResult<()> {
        if paths.is_empty() {
            return Ok(());
        }
        let Some(mut review) = self.matching_turn_review(session_id, cwd)? else {
            return Ok(());
        };
        if review.active.is_some() {
            return Ok(());
        }
        let turn = completed_turn(&review)?;
        let root = Path::new(&review.cwd);
        if !turn.edited.is_empty() || !changes(root, turn)?.is_empty() {
            return Ok(());
        }
        let workspace = project_root(cwd)?;
        // Paths that do not resolve inside the project are ignored: only
        // transcript-confirmed edits may seed a recovered turn.
        let edited: BTreeSet<_> = paths
            .iter()
            .filter_map(|path| resolve_edit_path(&workspace, root, path).ok())
            .collect();
        if edited.is_empty() {
            return Ok(());
        }
        let prefix = format!("refs/kernelcode/checkpoints/{session_id}/");
        let refs = run_git(
            root,
            &[
                "for-each-ref",
                "--sort=-committerdate",
                "--format=%(refname) %(objectname)",
                &prefix,
            ],
        )?;
        let refs: Vec<_> = String::from_utf8_lossy(&refs)
            .lines()
            .filter_map(|line| {
                line.split_once(' ')
                    .map(|(name, oid)| (name.to_string(), oid.to_string()))
            })
            .collect();
        let names: HashSet<_> = refs.iter().map(|(name, _)| name.as_str()).collect();
        let dir = self.session_dir(session_id);
        for (reference, before) in &refs {
            let Some(id) = reference
                .strip_prefix(&prefix)
                .and_then(|name| name.strip_suffix("/before"))
            else {
                continue;
            };
            if id == turn.id
                || names.contains(turn_ref(session_id, id, "after").as_str())
                || dir.join("turns").join(format!("{id}.json")).exists()
            {
                continue;
            }
            validate_id(id, "turn")?;
            let mut recovered = turn.clone();
            recovered.before = Some(before.clone());
            recovered.edited = edited.clone();
            // The orphan lost its original HEAD and overlap metadata. Review
            // remains available, but recovery must never make Undo available.
            recovered.head = None;
            recovered.shared = true;
            if !changes(root, &recovered)?
                .iter()
                .any(|change| edited.contains(&change.relative))
            {
                continue;
            }
            let mut archived = recovered.clone();
            archived.id = id.into();
            for saved in [archived, recovered.clone()] {
                write_json(
                    &dir.join("turns").join(format!("{}.json", saved.id)),
                    &SavedTurn {
                        cwd: review.cwd.clone(),
                        repo: review.repo.clone(),
                        turn: saved,
                    },
                )?;
            }
            review.latest = Some(recovered);
            return write_review(&dir, &review);
        }
        Ok(())
    }

    pub(super) fn matching_turn_review(
        &self,
        session_id: &str,
        cwd: &str,
    ) -> AppResult<Option<TurnReview>> {
        let Some(review) = read_review(&self.session_dir(session_id))? else {
            return Ok(None);
        };
        let root = std::fs::canonicalize(project_root(cwd)?).map_err(|e| e.to_string())?;
        Ok((review.cwd == path_to_js(&root)).then_some(review))
    }

    pub(super) fn active_turns(
        &self,
        root: &Path,
        except: &str,
    ) -> AppResult<Vec<(PathBuf, TurnReview)>> {
        let mut active = Vec::new();
        if !self.root.exists() {
            return Ok(active);
        }
        for entry in std::fs::read_dir(&self.root).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            if entry.file_name() == except {
                continue;
            }
            if let Some(review) = read_review(&entry.path())? {
                let other = Path::new(&review.cwd);
                if review.active.is_some() && (root.starts_with(other) || other.starts_with(root)) {
                    active.push((entry.path(), review));
                }
            }
        }
        Ok(active)
    }
}
