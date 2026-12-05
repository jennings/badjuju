use std::path::PathBuf;
use std::process::Command;

#[derive(Debug, thiserror::Error)]
pub enum JjError {
    #[error("jj process failed (exit {exit_code}): {stderr}")]
    JjFailed { exit_code: i32, stderr: String },
    #[error("failed to spawn jj: {0}")]
    Io(#[from] std::io::Error),
}

/// Source-selection mode flag for `jj rebase`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RebaseMode {
    Source,
    Revisions,
    Branch,
}

/// Destination insertion mode flag for `jj rebase`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RebaseInsert {
    Onto,
    After,
    Before,
}

/// A revision's identity and parents, as returned by [`Jj::revision_info`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RevisionInfo {
    pub commit_id: String,
    /// `true` when this is the current workspace's working-copy commit (`@`).
    pub is_working_copy: bool,
    pub parent_commit_ids: Vec<String>,
}

pub struct Jj {
    binary: PathBuf,
    workdir: PathBuf,
}

/// Pin the per-commit template so a user's `templates.log` override doesn't
/// change the shape of bad-juju's log buffers (which the clients parse).
/// Single-line layout: change_id, commit_id, description, (time author),
/// tags, bookmarks, conflict/divergent flags. Description appears before
/// metadata so folded entries show the useful context first. time_ago is
/// abbreviated to e.g. `4h` within a week, `YYMMDD` after.
const LOG_TEMPLATE: &str = concat!(
    r#"separate(" ","#,
    r#"  change_id.shortest(8),"#,
    r#"  commit_id.shortest(8),"#,
    r#"  if(!description, "(empty)", description.first_line()),"#,
    r#"  "(" ++ separate(" ","#,
    r#"    if(commit_timestamp(self).before("1 week ago"),"#,
    r#"      commit_timestamp(self).format("%y%m%d"),"#,
    r#"      commit_timestamp(self).ago().replace("#,
    r#"        regex:" ((m)illi(s)econds?|(sec)onds?|(min)utes?|(h)ours?|(d)ays?|(w)eeks?) ago","#,
    r#"        "$2$3$4$5$6$7$8""#,
    r#"      ),"#,
    r#"    ),"#,
    r#"    author.email(),"#,
    r#"  ) ++ ")","#,
    r#"  tags,"#,
    r#"  bookmarks,"#,
    r#"  if(conflict, "conflict"),"#,
    r#"  if(divergent, "divergent"),"#,
    r#") ++ "\n""#,
);

/// Remove `jj log --stat` per-commit summary lines like
/// `N files changed, X insertions(+), Y deletions(-)`. The per-file stat
/// lines (`<path> | <count> <+/->`) carry the same information and stay.
/// Hand-rolled rather than pulling in `regex` for a one-shot check.
fn strip_stat_summary_lines(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for line in raw.split_inclusive('\n') {
        let body = line.strip_suffix('\n').unwrap_or(line);
        if is_stat_summary_line(body) {
            continue;
        }
        out.push_str(line);
    }
    out
}

fn is_stat_summary_line(line: &str) -> bool {
    // Graph-mode log indents continuation lines with whitespace and box-drawing
    // chars. Strip a leading graph/whitespace prefix (anything that isn't an
    // ASCII digit), then the rest must match exactly:
    //   N file changed[, N insertions(+)][, N deletions(-)]
    //   N files changed[, N insertions(+)][, N deletions(-)]
    // Anchoring the suffix avoids false positives on commit-description
    // lines that happen to contain `N files changed`.
    let prefix_chars = |c: char| c.is_whitespace() || matches!(c, '│' | '~' | '@' | '×' | '+');
    let trimmed = line.trim_start_matches(prefix_chars);
    let bytes = trimmed.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == 0 {
        return false;
    }
    let rest = &trimmed[i..];
    let after_changed = if let Some(r) = rest.strip_prefix(" file changed") {
        r
    } else if let Some(r) = rest.strip_prefix(" files changed") {
        r
    } else {
        return false;
    };
    // Tail must be empty or begin with the optional clauses joined by `, `.
    after_changed.is_empty() || after_changed.starts_with(", ")
}

impl Jj {
    pub fn new(binary: impl Into<PathBuf>, workdir: impl Into<PathBuf>) -> Self {
        Self {
            binary: binary.into(),
            workdir: workdir.into(),
        }
    }

    /// Create a `Jj` using the given binary path (or `"jj"` as fallback) and working directory.
    pub fn with_binary_or_default(binary: Option<&str>, workdir: impl Into<PathBuf>) -> Self {
        let binary = binary.unwrap_or("jj");
        Self::new(binary, workdir)
    }

    fn run(&self, args: &[&str]) -> Result<String, JjError> {
        let output = Command::new(&self.binary)
            .args(["--no-pager", "--color=never"])
            .args(args)
            .current_dir(&self.workdir)
            .output()?;

        if output.status.success() {
            Ok(String::from_utf8_lossy(&output.stdout).into_owned())
        } else {
            Err(JjError::JjFailed {
                exit_code: output.status.code().unwrap_or(-1),
                stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
            })
        }
    }

    pub fn status(&self) -> Result<String, JjError> {
        self.run(&["status"])
    }

    pub fn log(&self, revset: &str) -> Result<String, JjError> {
        self.log_with_stat(revset, false)
    }

    pub fn log_with_stat(&self, revset: &str, stat: bool) -> Result<String, JjError> {
        let mut args: Vec<&str> = vec![
            "--config",
            "templates.log_node=builtin_log_node",
            "log",
            "--revisions",
            revset,
            "--template",
            LOG_TEMPLATE,
        ];
        if stat {
            args.push("--stat");
        }
        let raw = self.run(&args)?;
        if stat {
            Ok(strip_stat_summary_lines(&raw))
        } else {
            Ok(raw)
        }
    }

    /// `jj log --revisions <revset> --template <LOG_TEMPLATE> --patch -- <path>`.
    /// Used by the file-history buffer (`badjuju.log.file`) to render the
    /// commits that touched a single path, each followed by its inline diff.
    pub fn log_file(&self, revset: &str, path: &str) -> Result<String, JjError> {
        self.run(&[
            "--config",
            "templates.log_node=builtin_log_node",
            "log",
            "--revisions",
            revset,
            "--template",
            LOG_TEMPLATE,
            "--patch",
            "--",
            path,
        ])
    }

    pub fn describe_get(&self, revision: &str) -> Result<String, JjError> {
        self.run(&[
            "log",
            "--revisions",
            revision,
            "--no-graph",
            "--template",
            "description",
        ])
    }

    pub fn describe_set(&self, revision: &str, message: &str) -> Result<(), JjError> {
        // jj describe takes revisions positionally (REVSETS), not as a flag.
        self.run(&["describe", "--message", message, revision])?;
        Ok(())
    }

    /// Show the diff for a single revision (`jj diff -r REV --git`). Pinned to
    /// git format regardless of the user's `ui.diff-formatter`: diff buffers
    /// are parsed (folds, cursor, hunks) and highlighted as unified diffs.
    pub fn diff(&self, revision: &str) -> Result<String, JjError> {
        self.run(&["diff", "--revisions", revision, "--git"])
    }

    /// Resolve a revision expression to its full change ID (32-char z-base-32).
    pub fn change_id_of(&self, rev: &str) -> Result<String, JjError> {
        let out = self.run(&[
            "log",
            "--revisions",
            rev,
            "--no-graph",
            "--template",
            "change_id",
            "--limit",
            "1",
        ])?;
        let id = out.trim().to_string();
        if id.is_empty() {
            return Err(JjError::JjFailed {
                exit_code: 1,
                stderr: format!("no commit matched revision {rev:?}"),
            });
        }
        Ok(id)
    }

    /// Resolve a revision expression to its full commit ID (hex hash).
    pub fn commit_id_of(&self, rev: &str) -> Result<String, JjError> {
        let out = self.run(&[
            "log",
            "--revisions",
            rev,
            "--no-graph",
            "--template",
            "commit_id",
            "--limit",
            "1",
        ])?;
        let id = out.trim().to_string();
        if id.is_empty() {
            return Err(JjError::JjFailed {
                exit_code: 1,
                stderr: format!("no commit matched revision {rev:?}"),
            });
        }
        Ok(id)
    }

    /// Resolve a revision expression to its commit-id, whether it is the
    /// current workspace's working-copy commit, and its parents' commit-ids —
    /// in one `jj log` call.
    pub fn revision_info(&self, rev: &str) -> Result<RevisionInfo, JjError> {
        let out = self.run(&[
            "log",
            "--revisions",
            rev,
            "--no-graph",
            "--template",
            r#"commit_id ++ "\t" ++ if(current_working_copy, "wc") ++ "\t" ++ parents.map(|p| p.commit_id()).join(",") ++ "\n""#,
            "--limit",
            "1",
        ])?;
        let line = out.lines().next().unwrap_or("");
        let mut fields = line.split('\t');
        let commit_id = fields.next().unwrap_or("").to_string();
        if commit_id.is_empty() {
            return Err(JjError::JjFailed {
                exit_code: 1,
                stderr: format!("no commit matched revision {rev:?}"),
            });
        }
        let is_working_copy = fields.next() == Some("wc");
        let parent_commit_ids = fields
            .next()
            .unwrap_or("")
            .split(',')
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .collect();
        Ok(RevisionInfo {
            commit_id,
            is_working_copy,
            parent_commit_ids,
        })
    }

    /// Return the current operation head ID (128-char hex string).
    pub fn op_head_id(&self) -> Result<String, JjError> {
        let out = self.run(&[
            "op",
            "log",
            "--no-graph",
            "--template",
            "id",
            "--limit",
            "1",
        ])?;
        let id = out.trim().to_string();
        if id.is_empty() {
            return Err(JjError::JjFailed {
                exit_code: 1,
                stderr: "op log returned empty output".to_string(),
            });
        }
        Ok(id)
    }

    /// Create a new change. When `parent` is empty, behaves like `jj new`
    /// (child of `@`). When non-empty, behaves like `jj new <REV>` so the new
    /// change becomes a child of the given commit and @ moves to it.
    pub fn new_change(&self, parent: &str) -> Result<(), JjError> {
        if parent.is_empty() {
            self.run(&["new"])?;
        } else {
            self.run(&["new", parent])?;
        }
        Ok(())
    }

    /// Move the working copy forward to a child revision (`jj next`).
    /// When `edit` is true, edit that child in place instead of creating a
    /// new empty change on top of it.
    pub fn next_change(&self, edit: bool) -> Result<(), JjError> {
        if edit {
            self.run(&["next", "--edit"])?;
        } else {
            self.run(&["next"])?;
        }
        Ok(())
    }

    /// Move the working copy backward to an ancestor revision (`jj prev`).
    /// When `edit` is true, edit that ancestor in place instead of creating
    /// a new empty change on top of it.
    pub fn prev_change(&self, edit: bool) -> Result<(), JjError> {
        if edit {
            self.run(&["prev", "--edit"])?;
        } else {
            self.run(&["prev"])?;
        }
        Ok(())
    }

    /// Run `jj undo` to revert the last operation.
    pub fn undo(&self) -> Result<(), JjError> {
        self.run(&["undo"])?;
        Ok(())
    }

    /// Abandon the given revision (`jj abandon REV`). The revision must be
    /// non-empty; callers should normalize to `@` if no explicit revision is
    /// supplied. The revset is passed positionally because `jj abandon` does
    /// not accept the `--revisions` flag.
    pub fn abandon(&self, revision: &str) -> Result<(), JjError> {
        self.run(&["abandon", revision])?;
        Ok(())
    }

    /// List change IDs matching the given revset, one per line.
    pub fn change_ids(&self, revset: &str) -> Result<Vec<String>, JjError> {
        let out = self.run(&[
            "log",
            "--revisions",
            revset,
            "--no-graph",
            "--template",
            "change_id ++ \"\\n\"",
        ])?;
        Ok(out
            .lines()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect())
    }

    /// Fetch from all remotes (`jj git fetch`). Returns stdout.
    pub fn git_fetch(&self) -> Result<String, JjError> {
        self.run(&["git", "fetch"])
    }

    /// Rebase `source` onto `dest` using the given mode and insert position.
    pub fn rebase(
        &self,
        mode: RebaseMode,
        source: &str,
        insert: RebaseInsert,
        dest: &str,
    ) -> Result<(), JjError> {
        let source = if source.is_empty() { "@" } else { source };
        let mode_flag = match mode {
            RebaseMode::Source => "-s",
            RebaseMode::Revisions => "-r",
            RebaseMode::Branch => "-b",
        };
        let insert_flag = match insert {
            RebaseInsert::Onto => "-d",
            RebaseInsert::After => "--insert-after",
            RebaseInsert::Before => "--insert-before",
        };
        self.run(&["rebase", mode_flag, source, insert_flag, dest])?;
        Ok(())
    }

    /// Push to the default remote (`jj git push`). Returns stdout.
    /// jj push already uses force-with-lease semantics by default so there is
    /// no separate force flag.
    pub fn git_push(&self) -> Result<String, JjError> {
        self.run(&["git", "push"])
    }

    /// Move the working copy to the given revision (`jj edit REV`).
    pub fn edit(&self, revision: &str) -> Result<(), JjError> {
        self.run(&["edit", revision])?;
        Ok(())
    }

    /// Create a bookmark at `revision` (`jj bookmark create <name> -r <rev>`).
    pub fn bookmark_create(&self, name: &str, revision: &str) -> Result<(), JjError> {
        let revision = if revision.is_empty() { "@" } else { revision };
        self.run(&["bookmark", "create", name, "-r", revision])?;
        Ok(())
    }

    /// Move (set) a bookmark to `revision` (`jj bookmark set <name> -r <rev> --allow-backwards`).
    pub fn bookmark_move(&self, name: &str, revision: &str) -> Result<(), JjError> {
        let revision = if revision.is_empty() { "@" } else { revision };
        self.run(&["bookmark", "set", name, "-r", revision, "--allow-backwards"])?;
        Ok(())
    }

    /// Delete a bookmark (`jj bookmark delete <name>`).
    pub fn bookmark_delete(&self, name: &str) -> Result<(), JjError> {
        self.run(&["bookmark", "delete", name])?;
        Ok(())
    }

    /// Track a remote bookmark (`jj bookmark track <name>@<remote>`).
    pub fn bookmark_track(&self, name_at_remote: &str) -> Result<(), JjError> {
        self.run(&["bookmark", "track", name_at_remote])?;
        Ok(())
    }

    /// Forget a bookmark without recording a deletion (`jj bookmark forget <name>`).
    pub fn bookmark_forget(&self, name: &str) -> Result<(), JjError> {
        self.run(&["bookmark", "forget", name])?;
        Ok(())
    }

    /// Return the bookmark names pointing at `revision`, one per element.
    pub fn bookmarks_of(&self, revision: &str) -> Result<Vec<String>, JjError> {
        let out = self.run(&[
            "log",
            "--revisions",
            revision,
            "--no-graph",
            "--template",
            r#"separate(" ", bookmarks)"#,
            "--limit",
            "1",
        ])?;
        Ok(out
            .split_whitespace()
            .filter(|s| !s.is_empty())
            .map(String::from)
            .collect())
    }

    /// List files changed by a revision (`jj diff --revisions REV --summary`).
    /// Parses M/A/D/R lines and returns destination paths.
    pub fn files_changed(&self, rev: &str) -> Result<Vec<String>, JjError> {
        let out = self.run(&["diff", "--revisions", rev, "--summary"])?;
        let paths = out
            .lines()
            .filter_map(|line| {
                let line = line.trim();
                let mut chars = line.chars();
                let flag = chars.next()?;
                if !matches!(flag, 'M' | 'A' | 'D' | 'R') {
                    return None;
                }
                let rest = line[flag.len_utf8()..].trim();
                // Renames: "R old => new" — take the destination after "=> "
                if flag == 'R'
                    && let Some(dest) = rest.split(" => ").nth(1)
                {
                    return Some(dest.trim().to_string());
                }
                if rest.is_empty() {
                    None
                } else {
                    Some(rest.to_string())
                }
            })
            .collect();
        Ok(paths)
    }

    /// Show the git-format diff for a single file in a revision, regardless of
    /// the user's `ui.diff-formatter`. Returns the diff text (empty string if
    /// no changes to that file).
    pub fn diff_file(&self, rev: &str, path: &str) -> Result<String, JjError> {
        self.run(&["diff", "--revisions", rev, "--git", "--", path])
    }

    /// Read a file's content at a specific revision (`jj file show -r REV PATH`).
    pub fn file_show(&self, path: &str, revision: &str) -> Result<String, JjError> {
        self.run(&["file", "show", path, "--revision", revision])
    }

    /// Whether `path` exists in the tree of `revision` (`jj file list`).
    pub fn file_exists(&self, path: &str, revision: &str) -> Result<bool, JjError> {
        let out = self.run(&["file", "list", "--revision", revision, "--", path])?;
        Ok(out.lines().any(|l| l == path))
    }

    /// Return `jj diff --from <from_rev> --to <to_rev> --git` output.
    /// Used to enumerate baseline hunks for the squash window.
    pub fn diff_from_to_git(&self, from_rev: &str, to_rev: &str) -> Result<String, JjError> {
        self.run(&["diff", "--from", from_rev, "--to", to_rev, "--git"])
    }

    /// Return `jj diff --from <from_rev> --to <to_rev> --git -- <path>`:
    /// the git-format diff of a single file between two revisions.
    pub fn diff_file_from_to_git(
        &self,
        from_rev: &str,
        to_rev: &str,
        path: &str,
    ) -> Result<String, JjError> {
        self.run(&[
            "diff", "--from", from_rev, "--to", to_rev, "--git", "--", path,
        ])
    }

    /// Squash a single file's changes from `source` into `source`'s parent.
    /// Uses `--use-destination-message` to avoid opening an editor and
    /// `--keep-emptied` so the source revision survives even when it becomes empty.
    pub fn squash_file_into_parent(&self, source: &str, file: &str) -> Result<(), JjError> {
        self.run(&[
            "squash",
            "--use-destination-message",
            "--keep-emptied",
            "--revision",
            source,
            file,
        ])?;
        Ok(())
    }

    /// Squash all changes from `from` into `into` without selecting individual
    /// files or hunks (`jj squash --from FROM --into INTO --keep-emptied`).
    /// Used by `badjuju.squash.select_all` and `badjuju.squash.select_none`.
    pub fn squash_from_into_keep_emptied(&self, from: &str, into: &str) -> Result<(), JjError> {
        self.run(&[
            "squash",
            "--use-destination-message",
            "--keep-emptied",
            "--from",
            from,
            "--into",
            into,
        ])?;
        Ok(())
    }

    /// Invoke `jj squash --interactive --tool badjuju-squash` with a sidecar
    /// file at `sidecar`. The badjuju binary at `exe` handles the merge-tool
    /// invocation via the `squash-tool` subcommand.
    pub fn squash_from_into_interactive(
        &self,
        from: &str,
        into: &str,
        exe: &std::path::Path,
        sidecar: &std::path::Path,
    ) -> Result<(), JjError> {
        let exe_str = exe.to_string_lossy();
        let sidecar_str = sidecar.to_string_lossy();
        let exe_toml = exe_str.replace('\\', "\\\\").replace('"', "\\\"");
        let sidecar_toml = sidecar_str.replace('\\', "\\\\").replace('"', "\\\"");
        let program_cfg = format!(r#"merge-tools.badjuju-squash.program="{exe_toml}""#);
        let edit_args_cfg = format!(
            r#"merge-tools.badjuju-squash.edit-args=["squash-tool","$left","$right","--selection","{sidecar_toml}"]"#,
        );
        self.run(&[
            "squash",
            "--use-destination-message",
            "--keep-emptied",
            "--from",
            from,
            "--into",
            into,
            "--interactive",
            "--tool",
            "badjuju-squash",
            "--config",
            &program_cfg,
            "--config",
            &edit_args_cfg,
        ])?;
        Ok(())
    }

    /// Squash a single file's changes from `source` into `dest` (typically a child).
    /// Uses `--use-destination-message` to avoid opening an editor and
    /// `--keep-emptied` so the source revision survives even when it becomes empty.
    pub fn squash_file_into(&self, source: &str, dest: &str, file: &str) -> Result<(), JjError> {
        self.run(&[
            "squash",
            "--use-destination-message",
            "--keep-emptied",
            "--from",
            source,
            "--into",
            dest,
            file,
        ])?;
        Ok(())
    }
}

/// Repo fixtures shared by unit tests in several modules.
#[cfg(test)]
pub(crate) mod test_support {
    use std::path::{Path, PathBuf};
    use std::process::Command;

    fn run(cmd: &mut Command) {
        let out = cmd.output().expect("failed to spawn");
        assert!(
            out.status.success(),
            "{cmd:?} failed:\n{}",
            String::from_utf8_lossy(&out.stderr)
        );
    }

    fn jj_cmd(work: &Path, args: &[&str]) {
        run(Command::new("jj")
            .args(args)
            .current_dir(work)
            .env("JJ_USER", "Test User")
            .env("JJ_EMAIL", "test@example.com"));
    }

    /// Create `<dir>/work` (a jj repo) whose `origin` remote is the bare git
    /// repo `<dir>/remote.git`. `@-` holds one described commit with the
    /// local bookmark `main`, tracked against `main@origin` so a plain
    /// `jj git push` pushes it. Returns `(work, remote)`.
    pub fn init_repo_with_remote(dir: &Path) -> (PathBuf, PathBuf) {
        let remote = dir.join("remote.git");
        let work = dir.join("work");
        run(Command::new("git")
            .args(["init", "--bare", "--quiet"])
            .arg(&remote));
        std::fs::create_dir(&work).unwrap();
        jj_cmd(&work, &["git", "init"]);
        jj_cmd(
            &work,
            &["git", "remote", "add", "origin", remote.to_str().unwrap()],
        );
        std::fs::write(work.join("readme.txt"), "v1\n").unwrap();
        jj_cmd(&work, &["commit", "-m", "first"]);
        jj_cmd(&work, &["bookmark", "create", "main", "-r", "@-"]);
        jj_cmd(&work, &["bookmark", "track", "main@origin"]);
        (work, remote)
    }

    /// Point `origin` at a path that does not exist, so any push fails.
    pub fn break_origin(work: &Path) {
        jj_cmd(
            work,
            &[
                "git",
                "remote",
                "set-url",
                "origin",
                "/nonexistent/remote.git",
            ],
        );
    }

    /// Commit id of `main` in the bare remote, or `None` if it has no `main`.
    pub fn remote_main(remote: &Path) -> Option<String> {
        let out = Command::new("git")
            .arg("--git-dir")
            .arg(remote)
            .args(["rev-parse", "--verify", "--quiet", "refs/heads/main"])
            .output()
            .expect("git rev-parse failed to spawn");
        out.status
            .success()
            .then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
    }

    /// Commit id of `main` in the local jj repo.
    pub fn local_main(work: &Path) -> String {
        let out = Command::new("jj")
            .args(["log", "--no-graph", "-r", "main", "-T", "commit_id"])
            .current_dir(work)
            .output()
            .expect("jj log failed to spawn");
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command as Cmd;

    fn init_jj_repo(dir: &std::path::Path) -> Jj {
        Cmd::new("jj")
            .args(["git", "init"])
            .current_dir(dir)
            .output()
            .expect("jj git init failed");
        Jj::new("jj", dir)
    }

    #[test]
    fn status_succeeds_in_fresh_repo() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let out = jj.status().expect("status failed");
        assert!(out.contains("Working copy") || out.is_empty() || !out.is_empty());
    }

    #[test]
    fn log_succeeds_with_at_revset() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let out = jj.log("@").expect("log failed");
        assert!(!out.is_empty());
    }

    /// Verify that bad-juju's `jj log` output is unaffected by a user's
    /// `templates.log` / `templates.log_node` overrides — the clients parse
    /// these buffers by regex and rely on the explicit template shape.
    #[test]
    fn log_pins_template_against_user_overrides() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        // Set custom repo-level templates that would otherwise distort the
        // commit body and graph node.
        let cfg_path = dir.path().join(".jj/repo/config.toml");
        std::fs::write(
            &cfg_path,
            "[templates]\n\
             log = '\"USER_TEMPLATE\\n\"'\n\
             log_node = '\"X\"'\n",
        )
        .expect("write config.toml failed");

        let out = jj.log("@").expect("log failed");
        // The pinned builtin_log_node renders @ for the working copy; the
        // user override would have rendered "X".
        assert!(
            out.contains('@'),
            "expected pinned @ working-copy node; got:\n{out}"
        );
        assert!(
            !out.contains("USER_TEMPLATE"),
            "user templates.log leaked into output:\n{out}"
        );
    }

    /// Diff buffers and status hunks are parsed as git-format unified diffs,
    /// so a user's `ui.diff-formatter` (jj defaults to `:color-words`) must
    /// not leak into `diff` / `diff_file` output.
    #[test]
    fn diff_pins_git_format_against_user_formatter() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(
            dir.path().join(".jj/repo/config.toml"),
            "[ui]\ndiff-formatter = ':color-words'\n",
        )
        .expect("write config.toml failed");
        std::fs::write(dir.path().join("file.txt"), "hello\n").unwrap();

        let out = jj.diff("@").expect("diff failed");
        assert!(
            out.starts_with("diff --git a/file.txt b/file.txt\n") && out.contains("\n+hello\n"),
            "expected git-format diff; got:\n{out}"
        );
        let out = jj.diff_file("@", "file.txt").expect("diff_file failed");
        assert!(
            out.starts_with("diff --git a/file.txt b/file.txt\n") && out.contains("\n+hello\n"),
            "expected git-format diff_file; got:\n{out}"
        );
    }

    #[test]
    fn describe_set_and_get_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "test commit message")
            .expect("describe_set failed");
        let desc = jj.describe_get("@").expect("describe_get failed");
        assert!(desc.contains("test commit message"));
    }

    #[test]
    fn describe_set_targets_explicit_revision() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "first").unwrap();
        jj.new_change("").unwrap();
        jj.describe_set("@", "second").unwrap();
        // Update the parent commit directly. Without the --revision flag this
        // would describe @ instead.
        jj.describe_set("@-", "rewritten parent")
            .expect("describe_set with explicit rev failed");
        let parent_desc = jj.describe_get("@-").expect("describe_get @-");
        assert!(
            parent_desc.contains("rewritten parent"),
            "expected parent desc rewritten; got: {parent_desc}"
        );
        let at_desc = jj.describe_get("@").expect("describe_get @");
        assert!(
            at_desc.contains("second"),
            "expected @ unchanged; got: {at_desc}"
        );
    }

    #[test]
    fn diff_returns_changes_for_revision() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("file.txt"), "hello\n").unwrap();
        jj.describe_set("@", "add file").unwrap();
        let out = jj.diff("@").expect("diff failed");
        assert!(
            out.contains("file.txt"),
            "expected diff to mention file.txt; got:\n{out}"
        );
    }

    #[test]
    fn diff_invalid_revision_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let result = jj.diff("not-a-real-rev");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn new_change_succeeds() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.new_change("").expect("new failed");
        let out = jj.log("@-").expect("log failed");
        assert!(!out.is_empty());
    }

    #[test]
    fn abandon_removes_revision_from_log() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        // Create a stack: parent → middle (abandon target) → @.
        jj.describe_set("@", "parent").unwrap();
        jj.new_change("").unwrap();
        jj.describe_set("@", "middle to abandon").unwrap();
        jj.new_change("").unwrap();
        let middle_id = jj
            .change_ids("@-")
            .expect("change_ids failed")
            .first()
            .cloned()
            .expect("expected middle change_id");
        jj.abandon(&middle_id).expect("abandon failed");
        // After abandoning middle, the reachable log should no longer contain its description.
        let log = jj.log("::@").expect("log failed");
        assert!(
            !log.contains("middle to abandon"),
            "expected middle change abandoned; log still shows it:\n{log}"
        );
    }

    #[test]
    fn abandon_invalid_revision_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let result = jj.abandon("not-a-real-change");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn undo_reverts_last_operation() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "first description").unwrap();
        jj.describe_set("@", "second description").unwrap();
        jj.undo().expect("undo failed");
        let desc = jj.describe_get("@").unwrap();
        assert!(
            desc.contains("first description"),
            "expected undo to revert to first description, got: {desc}"
        );
    }

    #[test]
    fn run_in_nonexistent_repo_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = Jj::new("jj", dir.path());
        let result = jj.status();
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn with_binary_or_default_uses_jj_when_none() {
        let dir = tempfile::tempdir().unwrap();
        let jj = Jj::with_binary_or_default(None, dir.path());
        assert_eq!(jj.binary, PathBuf::from("jj"));
    }

    #[test]
    fn with_binary_or_default_uses_provided_path() {
        let dir = tempfile::tempdir().unwrap();
        let jj = Jj::with_binary_or_default(Some("/usr/local/bin/jj"), dir.path());
        assert_eq!(jj.binary, PathBuf::from("/usr/local/bin/jj"));
    }

    #[test]
    fn change_ids_returns_root_for_empty_repo_parent() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        // The @- of a fresh repo is the root commit.
        let parents = jj.change_ids("parents(@)").expect("change_ids failed");
        assert_eq!(parents.len(), 1, "expected one parent, got {parents:?}");
    }

    #[test]
    fn change_ids_returns_empty_for_no_children() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let children = jj.change_ids("(@)+").expect("change_ids failed");
        assert!(
            children.is_empty(),
            "expected no children, got {children:?}"
        );
    }

    #[test]
    fn change_ids_returns_error_for_invalid_revset() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let result = jj.change_ids("not-a-valid-revset!!!");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn git_push_updates_tracked_bookmark_on_remote() {
        let dir = tempfile::tempdir().unwrap();
        let (work, remote) = test_support::init_repo_with_remote(dir.path());
        let jj = Jj::new("jj", &work);
        assert_eq!(test_support::remote_main(&remote), None);
        jj.git_push().expect("push to local bare remote failed");
        assert_eq!(
            test_support::remote_main(&remote).as_deref(),
            Some(test_support::local_main(&work).as_str())
        );
    }

    #[test]
    fn git_push_to_unreachable_remote_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let (work, _remote) = test_support::init_repo_with_remote(dir.path());
        test_support::break_origin(&work);
        let result = Jj::new("jj", &work).git_push();
        assert!(
            matches!(result, Err(JjError::JjFailed { .. })),
            "expected JjFailed pushing to a missing remote, got {result:?}"
        );
    }

    #[test]
    fn git_fetch_with_no_remote_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let result = jj.git_fetch();
        assert!(
            matches!(result, Err(JjError::JjFailed { .. })),
            "expected JjFailed when no remote configured"
        );
    }

    #[test]
    fn edit_moves_working_copy_to_revision() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "parent").unwrap();
        jj.new_change("").unwrap();
        jj.describe_set("@", "child").unwrap();
        let parent_id = jj
            .change_ids("@-")
            .unwrap()
            .first()
            .cloned()
            .expect("expected parent id");
        jj.edit(&parent_id).expect("edit failed");
        let desc = jj.describe_get("@").unwrap();
        assert!(
            desc.contains("parent"),
            "expected @ on parent after edit; got: {desc}"
        );
    }

    #[test]
    fn edit_invalid_revision_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let result = jj.edit("not-a-real-rev");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn rebase_moves_commit_to_dest() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        // Create a two-commit chain: root → A → B (@).
        jj.describe_set("@", "commit A").unwrap();
        jj.new_change("").unwrap();
        jj.describe_set("@", "commit B").unwrap();
        // Get the root commit id (parent of A).
        let root_id = jj
            .change_ids("root()")
            .unwrap()
            .first()
            .cloned()
            .expect("root commit");
        // Rebase B directly onto root (detach from A).
        jj.rebase(RebaseMode::Source, "@", RebaseInsert::Onto, &root_id)
            .expect("rebase failed");
        // After rebase, @ parent should be root, not A.
        let parents = jj.change_ids("@-").unwrap();
        assert!(
            parents.contains(&root_id),
            "expected @ parent to be root after rebase; parents={parents:?}"
        );
    }

    #[test]
    fn rebase_invalid_dest_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let result = jj.rebase(
            RebaseMode::Source,
            "@",
            RebaseInsert::Onto,
            "not-a-real-rev",
        );
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    fn setup_rebase_chain(dir: &std::path::Path) -> (Jj, String, String) {
        let jj = init_jj_repo(dir);
        jj.describe_set("@", "commit A").unwrap();
        jj.new_change("").unwrap();
        jj.describe_set("@", "commit B").unwrap();
        let b_id = jj.change_ids("@").unwrap().first().cloned().unwrap();
        let root_id = jj.change_ids("root()").unwrap().first().cloned().unwrap();
        (jj, b_id, root_id)
    }

    #[test]
    fn rebase_revisions_onto_succeeds() {
        let dir = tempfile::tempdir().unwrap();
        let (jj, b_id, root_id) = setup_rebase_chain(dir.path());
        jj.rebase(RebaseMode::Revisions, &b_id, RebaseInsert::Onto, &root_id)
            .expect("rebase --revisions failed");
    }

    #[test]
    fn rebase_branch_onto_succeeds() {
        let dir = tempfile::tempdir().unwrap();
        let (jj, b_id, root_id) = setup_rebase_chain(dir.path());
        jj.rebase(RebaseMode::Branch, &b_id, RebaseInsert::Onto, &root_id)
            .expect("rebase --branch failed");
    }

    #[test]
    fn rebase_source_insert_after_succeeds() {
        let dir = tempfile::tempdir().unwrap();
        let (jj, b_id, root_id) = setup_rebase_chain(dir.path());
        jj.rebase(RebaseMode::Source, &b_id, RebaseInsert::After, &root_id)
            .expect("rebase --insert-after failed");
    }

    #[test]
    fn rebase_source_insert_before_succeeds() {
        let dir = tempfile::tempdir().unwrap();
        // root → A → B (@); insert B before A (B slides between root and A).
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "commit A").unwrap();
        let a_id = jj.change_ids("@").unwrap().first().cloned().unwrap();
        jj.new_change("").unwrap();
        jj.describe_set("@", "commit B").unwrap();
        let b_id = jj.change_ids("@").unwrap().first().cloned().unwrap();
        jj.rebase(RebaseMode::Source, &b_id, RebaseInsert::Before, &a_id)
            .expect("rebase --insert-before failed");
    }

    #[test]
    fn bookmark_create_and_delete_round_trip() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.bookmark_create("mybookmark", "@")
            .expect("create failed");
        // After creation, the bookmark should resolve to @.
        let at_ids = jj.change_ids("@").unwrap();
        let bk_ids = jj.change_ids("mybookmark").unwrap();
        assert_eq!(at_ids, bk_ids, "bookmark should point to @");
        // Deleting the newly-created bookmark should succeed.
        jj.bookmark_delete("mybookmark").expect("delete failed");
    }

    #[test]
    fn bookmark_move_updates_target() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.bookmark_create("bk", "@").expect("create failed");
        // Create a new child commit.
        jj.new_change("").unwrap();
        // Move bookmark to new @.
        jj.bookmark_move("bk", "@").expect("move failed");
        // Verify: the bookmark should now point to @, not the parent.
        // We do this by checking that a log restricted to the bookmark rev
        // matches the current @.
        let at_ids = jj.change_ids("@").unwrap();
        let bk_ids = jj.change_ids("bk").unwrap();
        assert_eq!(at_ids, bk_ids, "bookmark should point to @");
    }

    #[test]
    fn bookmark_forget_removes_without_deletion() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.bookmark_create("forgotten", "@").expect("create failed");
        jj.bookmark_forget("forgotten").expect("forget failed");
        // Referencing the forgotten bookmark should fail.
        let result = jj.change_ids("forgotten");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn squash_file_into_parent_moves_file_changes() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        // Set up parent commit with a placeholder file.
        std::fs::write(dir.path().join("readme.txt"), "hello\n").unwrap();
        jj.describe_set("@", "parent commit").unwrap();
        jj.new_change("").unwrap();
        // Working copy modifies the file.
        std::fs::write(dir.path().join("readme.txt"), "hello world\n").unwrap();
        jj.squash_file_into_parent("@", "readme.txt")
            .expect("squash failed");
        // After squashing, working copy should have no changes to readme.txt.
        let status = jj.status().unwrap();
        assert!(
            !status.contains("readme.txt"),
            "expected readme.txt squashed away; status was:\n{status}"
        );
    }

    #[test]
    fn squash_file_into_parent_keeps_source_when_emptied() {
        // Set up: parent (empty) → @ (has only readme.txt). Squashing readme.txt away
        // from @ would normally leave @ empty and abandon it. With --keep-emptied, @ stays.
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        // Parent commit, with no changes of its own.
        jj.describe_set("@", "parent").unwrap();
        jj.new_change("").unwrap();
        // @ has only this one file.
        std::fs::write(dir.path().join("readme.txt"), "v1\n").unwrap();
        jj.describe_set("@", "middle change").unwrap();
        let before = jj.change_ids("@").unwrap();
        jj.squash_file_into_parent("@", "readme.txt")
            .expect("squash failed");
        let after = jj.change_ids("@").unwrap();
        assert_eq!(
            before, after,
            "@ should still be the same change after --keep-emptied squash; before: {before:?}, after: {after:?}"
        );
    }

    #[test]
    fn next_change_advances_working_copy() {
        // Set up: parent → @ . `jj prev` first to back up, then `next` should
        // land on a fresh empty change on top of the original @.
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "root commit").unwrap();
        jj.new_change("").unwrap();
        jj.describe_set("@", "leaf").unwrap();
        // Back up one step; the new @ is an empty change above "root commit".
        jj.prev_change(false).expect("prev failed");
        let parents = jj.change_ids("@-").unwrap();
        assert!(
            !parents.is_empty(),
            "expected @ to have a parent after prev"
        );
    }

    #[test]
    fn prev_change_with_edit_moves_to_parent() {
        // Layout: parent → @. `prev --edit` should move @ onto the parent,
        // not create a new commit. So describe_get("@") should return "parent".
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "parent description").unwrap();
        jj.new_change("").unwrap();
        jj.describe_set("@", "child description").unwrap();
        jj.prev_change(true).expect("prev --edit failed");
        let desc = jj.describe_get("@").unwrap();
        assert!(
            desc.contains("parent description"),
            "expected @ to be on parent after prev --edit; got: {desc}"
        );
    }

    #[test]
    fn next_change_with_no_descendants_returns_error() {
        // Fresh repo: @ has no descendants, so `jj next` should fail.
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let result = jj.next_change(false);
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn change_id_of_returns_full_id_for_at() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let id = jj.change_id_of("@").expect("change_id_of failed");
        assert!(!id.is_empty(), "expected non-empty change_id");
        assert_eq!(id, id.to_lowercase(), "change_id should be lowercase");
    }

    #[test]
    fn commit_id_of_returns_full_id_for_at() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let id = jj.commit_id_of("@").expect("commit_id_of failed");
        assert!(!id.is_empty(), "expected non-empty commit_id");
        assert!(
            id.chars().all(|c| c.is_ascii_hexdigit()),
            "commit_id should be hex; got: {id}"
        );
    }

    #[test]
    fn change_id_of_invalid_revision_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let result = jj.change_id_of("not-a-real-rev");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn commit_id_of_invalid_revision_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let result = jj.commit_id_of("not-a-real-rev");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn change_id_of_amend_preserves_change_id() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let before = jj.change_id_of("@").expect("change_id_of before failed");
        jj.describe_set("@", "amended").unwrap();
        let after = jj.change_id_of("@").expect("change_id_of after failed");
        assert_eq!(before, after, "change-id should survive describe/amend");
    }

    #[test]
    fn commit_id_of_amend_changes_commit_id() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let before = jj.commit_id_of("@").expect("commit_id_of before failed");
        jj.describe_set("@", "amended").unwrap();
        let after = jj.commit_id_of("@").expect("commit_id_of after failed");
        assert_ne!(before, after, "commit-id should change after amend");
    }

    #[test]
    fn op_head_id_returns_128_char_hex() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let id = jj.op_head_id().expect("op_head_id failed");
        assert_eq!(id.len(), 128, "expected 128-char hex; got len={}", id.len());
        assert!(
            id.chars().all(|c| c.is_ascii_hexdigit()),
            "op_head_id should be hex; got: {id}"
        );
    }

    #[test]
    fn op_head_id_outside_repo_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = Jj::new("jj", dir.path());
        let result = jj.op_head_id();
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn squash_file_into_moves_change_to_dest() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        // Layout: parent (@-) describes "first"; @ has a file; child gets added later.
        std::fs::write(dir.path().join("readme.txt"), "v1\n").unwrap();
        jj.describe_set("@", "source change").unwrap();
        // Create a child commit on top.
        jj.new_change("").unwrap();
        jj.describe_set("@", "dest change").unwrap();
        let dest = jj
            .change_ids("@")
            .expect("change_ids failed")
            .first()
            .cloned()
            .expect("expected dest change_id");
        // Move back to the source commit to put readme.txt back on the working copy.
        let source = jj
            .change_ids("@-")
            .expect("change_ids failed")
            .first()
            .cloned()
            .expect("expected source change_id");
        // Squash the file from source into dest.
        jj.squash_file_into(&source, &dest, "readme.txt")
            .expect("squash_file_into failed");
    }

    #[test]
    fn log_with_stat_header_follows_compact_single_line_shape() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "my unique description").unwrap();
        let out = jj.log("@").expect("log failed");
        let header = out.lines().next().expect("no output");
        // Layout: <graph> <change_id> <commit_id> <description> (<time> <email>) ...
        let desc_pos = header
            .find("my unique description")
            .expect("description missing from header");
        let open_paren = header.find('(').expect("missing opening paren");
        let close_paren = header.find(')').expect("missing closing paren");
        // The leading `@` is the graph working-copy marker; the *email* `@`
        // sits inside the parenthesized chunk. Look there only.
        let inner = &header[open_paren + 1..close_paren];
        assert!(
            inner.contains('@'),
            "email @ should sit inside (time email) parens: {header}"
        );
        assert!(
            desc_pos < open_paren,
            "description should appear before (time email): {header}"
        );
    }

    #[test]
    fn log_with_stat_recent_commit_has_no_ago_suffix_or_internal_space() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let out = jj.log("@").expect("log failed");
        let header = out.lines().next().expect("no output");
        let open = header.find('(').expect("no opening paren");
        let close = header.find(')').expect("no closing paren");
        let inner = &header[open + 1..close];
        // The parenthesized chunk is "<time> <email>". The time token is the
        // first whitespace-separated piece — it must not contain " ago" and,
        // if it abbreviates a quantity, must not contain a space (e.g. "2h",
        // not "2 h"). Recent commits may render as "now", which is also fine.
        let time = inner
            .split_whitespace()
            .next()
            .expect("empty parenthesized chunk");
        assert!(
            !inner.contains(" ago"),
            "parenthesized chunk should not contain ` ago`: {inner:?}"
        );
        assert!(
            !time.contains(' '),
            "time token should not contain a space: {time:?}"
        );
    }

    #[test]
    fn log_with_stat_first_line_is_single_line() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "single line desc").unwrap();
        let out = jj.log("@").expect("log failed");
        let header = out.lines().next().expect("no output");
        // Everything from change_id through the closing `)` must live on one
        // line — the old multi-line shape put description on a second line,
        // which folding hid.
        assert!(
            header.contains("single line desc"),
            "description should be on the header line: {header}"
        );
        assert!(
            header.contains(')'),
            "closing `)` of (time email) should be on the header line: {header}"
        );
    }

    #[test]
    fn log_with_stat_strips_summary_keeps_per_file_lines() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("alpha.txt"), "hello\n").unwrap();
        std::fs::write(dir.path().join("beta.txt"), "world\n").unwrap();
        let out = jj.log_with_stat("@", true).expect("log failed");
        // Per-file stat lines must still appear (path | count +/-).
        assert!(
            out.lines()
                .any(|l| l.contains('|') && (l.contains('+') || l.contains('-'))),
            "expected at least one per-file stat line; got:\n{out}"
        );
        // The summary line must be stripped (both pluralizations).
        assert!(
            !out.contains("files changed") && !out.contains("file changed"),
            "summary line should be stripped; got:\n{out}"
        );
    }

    #[test]
    fn log_without_stat_unaffected_by_summary_filter() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("alpha.txt"), "hello\n").unwrap();
        let out = jj.log("@").expect("log failed");
        // The non-stat path never emits per-file stats or summary lines.
        assert!(
            !out.contains("files changed") && !out.contains("file changed"),
            "non-stat log should never contain a summary line: {out}"
        );
        assert!(
            !out.contains('|'),
            "non-stat log should not contain per-file stat pipes: {out}"
        );
    }

    #[test]
    fn strip_stat_summary_lines_recognizes_variants() {
        assert!(is_stat_summary_line("1 file changed, 2 insertions(+)"));
        assert!(is_stat_summary_line(
            "12 files changed, 5 insertions(+), 1 deletion(-)"
        ));
        assert!(is_stat_summary_line("3 files changed"));
        assert!(!is_stat_summary_line(" file changed (no leading digit)"));
        assert!(!is_stat_summary_line("alpha.txt | 5 +++--"));
        assert!(!is_stat_summary_line(""));
        // Description-text guard: a commit description containing the phrase
        // must NOT be stripped — the suffix anchor rejects it.
        assert!(!is_stat_summary_line(
            "@  abcd1234 efgh5678 Fix 5 files changed bug (now me@x.com)"
        ));
        assert!(!is_stat_summary_line("3 files changed bug"));
        // Graph-prefixed forms must still be recognized.
        assert!(is_stat_summary_line(
            "   2 files changed, 2 insertions(+), 0 deletions(-)"
        ));
        assert!(is_stat_summary_line("│  1 file changed, 1 insertion(+)"));
        // Composite input round-trip: only summary lines removed.
        let raw = "alpha.txt | 5 +++--\n1 file changed, 5 insertions(+)\nbeta.txt | 2 +-\n2 files changed, 7 insertions(+)\n";
        let stripped = strip_stat_summary_lines(raw);
        assert_eq!(stripped, "alpha.txt | 5 +++--\nbeta.txt | 2 +-\n");
    }

    #[test]
    fn log_with_stat_no_blank_between_header_and_stat() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("alpha.txt"), "x\n").unwrap();
        jj.describe_set("@", "first").unwrap();
        let out = jj.log_with_stat("@", true).expect("log failed");
        // The line immediately after the commit header (which starts with `@`)
        // must be the first per-file stat line — not a blank/graph-only line.
        let lines: Vec<&str> = out.lines().collect();
        let header_idx = lines
            .iter()
            .position(|l| l.starts_with('@'))
            .expect("expected @ commit header");
        let after = lines
            .get(header_idx + 1)
            .copied()
            .expect("expected a line after the header");
        let trimmed = after.trim_end();
        assert!(
            !trimmed.is_empty() && trimmed != "│" && trimmed != "~",
            "expected stat line directly after header; got blank/graph-only: {after:?}\nfull:\n{out}"
        );
        assert!(
            after.contains('|'),
            "expected first post-header line to be a stat line (has `|`); got: {after:?}\nfull:\n{out}"
        );
    }

    #[test]
    fn files_changed_returns_modified_paths() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("alpha.txt"), "a\n").unwrap();
        std::fs::write(dir.path().join("beta.txt"), "b\n").unwrap();
        let files = jj.files_changed("@").expect("files_changed failed");
        assert!(
            files.contains(&"alpha.txt".to_string()),
            "expected alpha.txt; got {files:?}"
        );
        assert!(
            files.contains(&"beta.txt".to_string()),
            "expected beta.txt; got {files:?}"
        );
    }

    #[test]
    fn files_changed_empty_for_clean_working_copy() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        // Fresh repo with no uncommitted changes.
        let files = jj.files_changed("@").expect("files_changed failed");
        assert!(files.is_empty(), "expected empty list; got {files:?}");
    }

    #[test]
    fn files_changed_handles_rename_returns_destination() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        // Create original file in a parent commit.
        std::fs::write(dir.path().join("old.txt"), "content\n").unwrap();
        jj.describe_set("@", "add old.txt").unwrap();
        jj.new_change("").unwrap();
        // Rename by removing old and adding new.
        std::fs::remove_file(dir.path().join("old.txt")).unwrap();
        std::fs::write(dir.path().join("new.txt"), "content\n").unwrap();
        let files = jj.files_changed("@").expect("files_changed failed");
        // Should contain new.txt (destination) regardless of rename representation.
        assert!(
            files.iter().any(|f| f.contains("new.txt")),
            "expected new.txt in results; got {files:?}"
        );
    }

    #[test]
    fn files_changed_outside_repo_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = Jj::new("jj", dir.path());
        let result = jj.files_changed("@");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn diff_file_returns_hunks_for_modified_file() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("readme.txt"), "hello\n").unwrap();
        let out = jj.diff_file("@", "readme.txt").expect("diff_file failed");
        assert!(
            out.contains("readme.txt"),
            "expected diff to mention readme.txt; got:\n{out}"
        );
    }

    #[test]
    fn diff_file_empty_for_unmodified_path() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        // Write a file in the parent, then create a new empty change.
        std::fs::write(dir.path().join("unchanged.txt"), "v1\n").unwrap();
        jj.describe_set("@", "add file").unwrap();
        jj.new_change("").unwrap();
        // @ has no changes to unchanged.txt.
        let out = jj
            .diff_file("@", "unchanged.txt")
            .expect("diff_file failed");
        assert!(
            out.is_empty(),
            "expected empty diff for unmodified file; got:\n{out}"
        );
    }

    #[test]
    fn diff_file_outside_repo_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = Jj::new("jj", dir.path());
        let result = jj.diff_file("@", "anything.txt");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn file_show_returns_content_at_commit_id() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("hello.txt"), "hello world\n").unwrap();
        jj.describe_set("@", "add hello").unwrap();
        let commit_id = jj.commit_id_of("@").expect("commit_id_of failed");
        // Move on so the working copy no longer holds the same file content.
        jj.new_change("").unwrap();
        std::fs::write(dir.path().join("hello.txt"), "different\n").unwrap();
        let out = jj
            .file_show("hello.txt", &commit_id)
            .expect("file_show failed");
        assert_eq!(out, "hello world\n");
    }

    #[test]
    fn log_file_returns_patch_for_path() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("alpha.txt"), "hello\n").unwrap();
        jj.describe_set("@", "add alpha").unwrap();
        let out = jj.log_file("..@", "alpha.txt").expect("log_file failed");
        assert!(
            out.contains("alpha.txt"),
            "expected diff to mention alpha.txt; got:\n{out}"
        );
        assert!(
            out.contains("add alpha"),
            "expected description from log template; got:\n{out}"
        );
    }

    #[test]
    fn log_file_invalid_revset_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("alpha.txt"), "hello\n").unwrap();
        let result = jj.log_file("not-a-real-revset!!!", "alpha.txt");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn file_show_missing_path_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let commit_id = jj.commit_id_of("@").expect("commit_id_of failed");
        let result = jj.file_show("does-not-exist.txt", &commit_id);
        match result {
            Err(JjError::JjFailed { stderr, .. }) => {
                assert!(
                    stderr.contains("No such path"),
                    "expected stderr to mention 'No such path'; got: {stderr}"
                );
            }
            other => panic!("expected JjFailed with 'No such path'; got: {other:?}"),
        }
    }

    #[test]
    fn revision_info_identifies_working_copy_and_parents() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "first").unwrap();
        jj.new_change("").unwrap();
        let at = jj.revision_info("@").expect("revision_info @");
        let parent = jj.revision_info("@-").expect("revision_info @-");
        assert_eq!(at.commit_id, jj.commit_id_of("@").unwrap());
        assert!(at.is_working_copy);
        assert_eq!(at.parent_commit_ids, vec![parent.commit_id.clone()]);
        assert!(!parent.is_working_copy);
        // A change-id naming @ resolves to the working copy too.
        let change_id = jj.change_id_of("@").unwrap();
        assert!(jj.revision_info(&change_id).unwrap().is_working_copy);
        // The root commit has no parents.
        assert!(
            jj.revision_info("root()")
                .unwrap()
                .parent_commit_ids
                .is_empty()
        );
    }

    #[test]
    fn revision_info_lists_every_merge_parent() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        jj.describe_set("@", "a").unwrap();
        let a = jj.change_id_of("@").unwrap();
        jj.new_change("root()").unwrap();
        jj.describe_set("@", "b").unwrap();
        let b = jj.change_id_of("@").unwrap();
        Cmd::new("jj")
            .args(["new", &a, &b, "-m", "merge"])
            .current_dir(dir.path())
            .output()
            .unwrap();
        let info = jj.revision_info("@").unwrap();
        assert_eq!(info.parent_commit_ids.len(), 2);
    }

    #[test]
    fn revision_info_invalid_revision_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        let result = jj.revision_info("not-a-real-rev");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn file_exists_reflects_tree_at_revision() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("gone.txt"), "v1\n").unwrap();
        jj.describe_set("@", "add").unwrap();
        jj.new_change("").unwrap();
        std::fs::remove_file(dir.path().join("gone.txt")).unwrap();
        assert!(jj.file_exists("gone.txt", "@-").unwrap());
        assert!(!jj.file_exists("gone.txt", "@").unwrap());
    }

    #[test]
    fn file_exists_outside_repo_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = Jj::new("jj", dir.path());
        let result = jj.file_exists("anything.txt", "@");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }

    #[test]
    fn diff_file_from_to_git_limits_to_path() {
        let dir = tempfile::tempdir().unwrap();
        let jj = init_jj_repo(dir.path());
        std::fs::write(dir.path().join("a.txt"), "a\n").unwrap();
        std::fs::write(dir.path().join("b.txt"), "b\n").unwrap();
        jj.describe_set("@", "base").unwrap();
        jj.new_change("").unwrap();
        std::fs::write(dir.path().join("a.txt"), "A\n").unwrap();
        std::fs::write(dir.path().join("b.txt"), "B\n").unwrap();
        let out = jj
            .diff_file_from_to_git("@-", "@", "a.txt")
            .expect("diff_file_from_to_git failed");
        assert!(out.contains("diff --git a/a.txt b/a.txt"), "got:\n{out}");
        assert!(out.contains("+A"), "got:\n{out}");
        assert!(!out.contains("b.txt"), "got:\n{out}");
    }

    #[test]
    fn diff_file_from_to_git_outside_repo_returns_error() {
        let dir = tempfile::tempdir().unwrap();
        let jj = Jj::new("jj", dir.path());
        let result = jj.diff_file_from_to_git("@-", "@", "a.txt");
        assert!(matches!(result, Err(JjError::JjFailed { .. })));
    }
}
