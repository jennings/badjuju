use serde::Serialize;

/// A single entry in a keymap profile table.
#[derive(Debug, Clone, Serialize)]
pub struct KeymapEntry {
    pub key: &'static str,
    /// Stable LSP command identifier (e.g. "badjuju.new").
    pub action: &'static str,
    pub description: &'static str,
    /// Buffer types this entry applies to.
    pub windows: &'static [&'static str],
}

/// Named keymap profiles selectable via `initializationOptions.keymapProfile`.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub enum KeymapProfile {
    #[default]
    Magit,
    Vim,
    None,
}

impl KeymapProfile {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Magit => "magit",
            Self::Vim => "vim",
            Self::None => "none",
        }
    }
}

impl std::str::FromStr for KeymapProfile {
    type Err = ();

    fn from_str(s: &str) -> Result<Self, ()> {
        match s {
            "magit" => Ok(Self::Magit),
            "vim" => Ok(Self::Vim),
            "none" => Ok(Self::None),
            _ => Err(()),
        }
    }
}

static MAGIT_ENTRIES: &[KeymapEntry] = &[
    // Status-only
    KeymapEntry {
        key: "n",
        action: "badjuju.new",
        description: "new change",
        windows: &["status"],
    },
    KeymapEntry {
        key: "L",
        action: "badjuju.log",
        description: "open log",
        windows: &["status"],
    },
    KeymapEntry {
        key: "l f",
        action: "badjuju.log.file",
        description: "log for file at cursor",
        windows: &["status"],
    },
    KeymapEntry {
        key: "s",
        action: "badjuju.squash.commit",
        description: "select squash source or destination",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "S",
        action: "badjuju.squash",
        description: "squash file at cursor",
        windows: &["status"],
    },
    KeymapEntry {
        key: "x",
        action: "badjuju.cancel",
        description: "cancel pending squash / rebase",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "u",
        action: "badjuju.unsquash",
        description: "unsquash file at cursor from parent into child",
        windows: &["status"],
    },
    KeymapEntry {
        key: "f",
        action: "badjuju.fetch",
        description: "git fetch",
        windows: &["status"],
    },
    KeymapEntry {
        key: "p",
        action: "badjuju.push",
        description: "git push",
        windows: &["status"],
    },
    KeymapEntry {
        key: "P",
        action: "badjuju.push",
        description: "git push (force)",
        windows: &["status"],
    },
    KeymapEntry {
        key: "U",
        action: "badjuju.undo",
        description: "jj undo",
        windows: &["status", "log"],
    },
    // Bookmark chord
    KeymapEntry {
        key: "b c",
        action: "badjuju.bookmark",
        description: "create bookmark",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "b m",
        action: "badjuju.bookmark",
        description: "move bookmark",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "b d",
        action: "badjuju.bookmark",
        description: "delete bookmark",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "b t",
        action: "badjuju.bookmark",
        description: "track bookmark",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "b f",
        action: "badjuju.bookmark",
        description: "forget bookmark",
        windows: &["status", "log"],
    },
    // Commit chord
    KeymapEntry {
        key: "c n",
        action: "badjuju.new",
        description: "new commit",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "c w",
        action: "badjuju.describe",
        description: "describe commit (reword)",
        windows: &["status", "log", "diff"],
    },
    // Two-step rebase: pick source + scope, then destination + position.
    KeymapEntry {
        key: "r s",
        action: "badjuju.rebase.source",
        description: "rebase: select source (--source)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "r r",
        action: "badjuju.rebase.source",
        description: "rebase: select source (--revisions)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "r b",
        action: "badjuju.rebase.source",
        description: "rebase: select source (--branch)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "r o",
        action: "badjuju.rebase.commit",
        description: "rebase: apply onto destination (--destination)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "r A",
        action: "badjuju.rebase.commit",
        description: "rebase: apply after destination (--insert-after)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "r B",
        action: "badjuju.rebase.commit",
        description: "rebase: apply before destination (--insert-before)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "e",
        action: "badjuju.edit",
        description: "edit commit at cursor (move @)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "d",
        action: "badjuju.diff",
        description: "diff change at cursor (updates on amend)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "D",
        action: "badjuju.diff.commit",
        description: "diff commit at cursor (pinned, immutable)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "=",
        action: "badjuju.diff",
        description: "diff change at cursor (alias for d)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "a",
        action: "badjuju.abandon",
        description: "abandon commit at cursor",
        windows: &["status", "log"],
    },
    // RET — context-dispatched: apply revset shortcut on JJ: shortcut lines
    // (log buffer only), otherwise invoke textDocument/definition at point:
    // file/hunk rows visit the file (the editable working-tree file at @, a
    // snapshot elsewhere, the old side on `-` rows); commit rows open the diff.
    KeymapEntry {
        key: "RET",
        action: "(editor)",
        description: "apply revset shortcut / visit file or diff at cursor",
        windows: &["status", "log", "diff"],
    },
    // Ctrl-RET — textDocument/implementation: always the working-tree file,
    // with the line followed from the cursor's revision to @.
    KeymapEntry {
        key: "Ctrl-RET",
        action: "(editor)",
        description: "visit working-copy file at cursor",
        windows: &["status", "log", "diff"],
    },
    // All main windows
    KeymapEntry {
        key: "R",
        action: "badjuju.refresh",
        description: "refresh",
        windows: &["status", "log", "diff"],
    },
    // Fold toggle
    KeymapEntry {
        key: "Tab",
        action: "(editor)",
        description: "toggle fold at cursor",
        windows: &["status", "squash"],
    },
    // Close (all main windows)
    KeymapEntry {
        key: "q",
        action: "",
        description: "close",
        windows: &["status", "log", "diff"],
    },
    // Help (all windows)
    KeymapEntry {
        key: "?",
        action: "badjuju.help",
        description: "show help",
        windows: &["status", "log", "diff", "describe"],
    },
    // Describe-only
    KeymapEntry {
        key: "Ctrl-c Ctrl-c",
        action: "badjuju.describe.finalize",
        description: "finalize commit (save and close)",
        windows: &["describe"],
    },
    KeymapEntry {
        key: "Ctrl-c Ctrl-k",
        action: "badjuju.describe.abort",
        description: "abort (close without saving)",
        windows: &["describe"],
    },
    // Squash window
    KeymapEntry {
        key: "s",
        action: "badjuju.squash.toggle",
        description: "toggle hunk or file (move between selected/remaining)",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "e",
        action: "badjuju.squash.edit_hunk",
        description: "edit hunk before squashing",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "a",
        action: "badjuju.squash.select_all",
        description: "select all changes",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "A",
        action: "badjuju.squash.select_none",
        description: "deselect all changes",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "u",
        action: "badjuju.undo",
        description: "jj undo",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "q",
        action: "",
        description: "close",
        windows: &["squash"],
    },
    // Hunk-edit buffer — save to apply, close to discard.
    KeymapEntry {
        key: "(save)",
        action: "(editor)",
        description: "apply edited hunk and close",
        windows: &["hunk-edit"],
    },
    KeymapEntry {
        key: "q",
        action: "",
        description: "close (discard pending edit)",
        windows: &["hunk-edit"],
    },
];

/// Fugitive-style two-letter verb profile.
static VIM_ENTRIES: &[KeymapEntry] = &[
    // Status-only
    KeymapEntry {
        key: "nn",
        action: "badjuju.new",
        description: "new change",
        windows: &["status"],
    },
    KeymapEntry {
        key: "ll",
        action: "badjuju.log",
        description: "open log",
        windows: &["status"],
    },
    KeymapEntry {
        key: "l f",
        action: "badjuju.log.file",
        description: "log for file at cursor",
        windows: &["status"],
    },
    KeymapEntry {
        key: "ss",
        action: "badjuju.squash.commit",
        description: "select squash source or destination",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "SS",
        action: "badjuju.squash",
        description: "squash file at cursor",
        windows: &["status"],
    },
    KeymapEntry {
        key: "x",
        action: "badjuju.cancel",
        description: "cancel pending squash / rebase",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "uu",
        action: "badjuju.unsquash",
        description: "unsquash file at cursor from parent into child",
        windows: &["status"],
    },
    KeymapEntry {
        key: "ff",
        action: "badjuju.fetch",
        description: "git fetch",
        windows: &["status"],
    },
    KeymapEntry {
        key: "pp",
        action: "badjuju.push",
        description: "git push",
        windows: &["status"],
    },
    KeymapEntry {
        key: "PP",
        action: "badjuju.push",
        description: "git push (force)",
        windows: &["status"],
    },
    KeymapEntry {
        key: "UU",
        action: "badjuju.undo",
        description: "jj undo",
        windows: &["status", "log"],
    },
    // Status + log
    // Bookmark chord
    KeymapEntry {
        key: "bb c",
        action: "badjuju.bookmark",
        description: "create bookmark",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "bb m",
        action: "badjuju.bookmark",
        description: "move bookmark",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "bb d",
        action: "badjuju.bookmark",
        description: "delete bookmark",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "bb t",
        action: "badjuju.bookmark",
        description: "track bookmark",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "bb f",
        action: "badjuju.bookmark",
        description: "forget bookmark",
        windows: &["status", "log"],
    },
    // Commit chord
    KeymapEntry {
        key: "c n",
        action: "badjuju.new",
        description: "new commit",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "c w",
        action: "badjuju.describe",
        description: "describe commit (reword)",
        windows: &["status", "log", "diff"],
    },
    // Two-step rebase: pick source + scope, then destination + position.
    KeymapEntry {
        key: "rr s",
        action: "badjuju.rebase.source",
        description: "rebase: select source (--source)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "rr r",
        action: "badjuju.rebase.source",
        description: "rebase: select source (--revisions)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "rr b",
        action: "badjuju.rebase.source",
        description: "rebase: select source (--branch)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "rr o",
        action: "badjuju.rebase.commit",
        description: "rebase: apply onto destination (--destination)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "rr A",
        action: "badjuju.rebase.commit",
        description: "rebase: apply after destination (--insert-after)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "rr B",
        action: "badjuju.rebase.commit",
        description: "rebase: apply before destination (--insert-before)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "ee",
        action: "badjuju.edit",
        description: "edit commit at cursor (move @)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "dd",
        action: "badjuju.describe",
        description: "describe commit at cursor",
        windows: &["status", "log", "diff"],
    },
    KeymapEntry {
        key: "d",
        action: "badjuju.diff",
        description: "diff change at cursor (updates on amend)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "D",
        action: "badjuju.diff.commit",
        description: "diff commit at cursor (pinned, immutable)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "=",
        action: "badjuju.diff",
        description: "diff change at cursor (alias for d)",
        windows: &["status", "log"],
    },
    KeymapEntry {
        key: "aa",
        action: "badjuju.abandon",
        description: "abandon commit at cursor",
        windows: &["status", "log"],
    },
    // All main windows
    KeymapEntry {
        key: "R",
        action: "badjuju.refresh",
        description: "refresh",
        windows: &["status", "log", "diff"],
    },
    // RET — context-dispatched: apply revset shortcut on JJ: shortcut lines
    // (log buffer only), otherwise invoke textDocument/definition at point.
    // Bound in every profile by every client.
    KeymapEntry {
        key: "RET",
        action: "(editor)",
        description: "apply revset shortcut / visit file or diff at cursor",
        windows: &["status", "log", "diff"],
    },
    // Ctrl-RET — textDocument/implementation: always the working-tree file.
    KeymapEntry {
        key: "Ctrl-RET",
        action: "(editor)",
        description: "visit working-copy file at cursor",
        windows: &["status", "log", "diff"],
    },
    // Fold toggle
    KeymapEntry {
        key: "Tab",
        action: "(editor)",
        description: "toggle fold at cursor",
        windows: &["status", "squash"],
    },
    // Close
    KeymapEntry {
        key: "q",
        action: "",
        description: "close",
        windows: &["status", "log", "diff"],
    },
    // Help
    KeymapEntry {
        key: "?",
        action: "badjuju.help",
        description: "show help",
        windows: &["status", "log", "diff", "describe"],
    },
    // Describe-only
    KeymapEntry {
        key: "Ctrl-c Ctrl-c",
        action: "badjuju.describe.finalize",
        description: "finalize commit (save and close)",
        windows: &["describe"],
    },
    KeymapEntry {
        key: "Ctrl-c Ctrl-k",
        action: "badjuju.describe.abort",
        description: "abort (close without saving)",
        windows: &["describe"],
    },
    // Squash window
    KeymapEntry {
        key: "s",
        action: "badjuju.squash.toggle",
        description: "toggle hunk or file (move between selected/remaining)",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "e",
        action: "badjuju.squash.edit_hunk",
        description: "edit hunk before squashing",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "a",
        action: "badjuju.squash.select_all",
        description: "select all changes",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "A",
        action: "badjuju.squash.select_none",
        description: "deselect all changes",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "u",
        action: "badjuju.undo",
        description: "jj undo",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "q",
        action: "",
        description: "close",
        windows: &["squash"],
    },
    KeymapEntry {
        key: "(save)",
        action: "(editor)",
        description: "apply edited hunk and close",
        windows: &["hunk-edit"],
    },
    KeymapEntry {
        key: "q",
        action: "",
        description: "close (discard pending edit)",
        windows: &["hunk-edit"],
    },
];

/// Return the keymap entries for a given profile and window type.
pub fn entries_for_window(profile: &KeymapProfile, window: &str) -> Vec<&'static KeymapEntry> {
    let table = match profile {
        KeymapProfile::Magit => MAGIT_ENTRIES,
        KeymapProfile::Vim => VIM_ENTRIES,
        KeymapProfile::None => return vec![],
    };
    table
        .iter()
        .filter(|e| e.windows.contains(&window))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn keys_for(profile: &KeymapProfile, window: &str) -> Vec<&'static str> {
        entries_for_window(profile, window)
            .into_iter()
            .map(|e| e.key)
            .collect()
    }

    /// True when any bound key equals `prefix` exactly OR starts with
    /// `prefix` followed by a space (a chord that begins with `prefix`).
    fn has_key_prefix(keys: &[&str], prefix: &str) -> bool {
        keys.iter().any(|k| {
            *k == prefix
                || k.strip_prefix(prefix)
                    .is_some_and(|rest| rest.starts_with(' '))
        })
    }

    #[test]
    fn magit_status_contains_all_expected_keys() {
        let keys = keys_for(&KeymapProfile::Magit, "status");
        for key in [
            "n", "L", "c", "b", "r", "e", "d", "D", "s", "S", "U", "a", "f", "p", "P", "u", "R",
            "q", "?", "Tab", "RET",
        ] {
            assert!(
                has_key_prefix(&keys, key),
                "missing key `{key}` in magit status: {keys:?}"
            );
        }
    }

    #[test]
    fn magit_log_contains_expected_keys() {
        let keys = keys_for(&KeymapProfile::Magit, "log");
        for key in [
            "c", "b", "r", "e", "d", "D", "s", "x", "a", "R", "q", "?", "RET",
        ] {
            assert!(
                has_key_prefix(&keys, key),
                "missing key `{key}` in magit log: {keys:?}"
            );
        }
    }

    #[test]
    fn magit_diff_has_refresh_close_help() {
        let keys = keys_for(&KeymapProfile::Magit, "diff");
        for key in ["R", "q", "?", "RET", "Ctrl-RET"] {
            assert!(
                has_key_prefix(&keys, key),
                "missing key `{key}` in magit diff: {keys:?}"
            );
        }
    }

    #[test]
    fn magit_squash_has_toggle_select_close() {
        let keys = keys_for(&KeymapProfile::Magit, "squash");
        for key in ["s", "a", "A", "u", "q", "Tab"] {
            assert!(
                has_key_prefix(&keys, key),
                "missing key `{key}` in magit squash: {keys:?}"
            );
        }
    }

    #[test]
    fn squash_has_undo_key_in_both_profiles() {
        for profile in [KeymapProfile::Magit, KeymapProfile::Vim] {
            let entries = entries_for_window(&profile, "squash");
            assert!(
                entries
                    .iter()
                    .any(|e| (e.key == "u" || e.key == "uu") && e.description.contains("undo")),
                "missing undo binding in {profile:?} squash"
            );
        }
    }

    #[test]
    fn squash_has_tab_fold_toggle() {
        for profile in [KeymapProfile::Magit, KeymapProfile::Vim] {
            let entries = entries_for_window(&profile, "squash");
            assert!(
                entries
                    .iter()
                    .any(|e| e.key == "Tab" && e.description.contains("toggle fold")),
                "missing Tab fold toggle in {profile:?} squash"
            );
        }
    }

    #[test]
    fn squash_has_edit_key() {
        for profile in [KeymapProfile::Magit, KeymapProfile::Vim] {
            let entries = entries_for_window(&profile, "squash");
            assert!(
                entries.iter().any(|e| {
                    (e.key == "e" || e.key == "ee") && e.description.contains("edit hunk")
                }),
                "missing edit-hunk binding in {profile:?} squash"
            );
        }
    }

    #[test]
    fn hunk_edit_has_save_and_close() {
        for profile in [KeymapProfile::Magit, KeymapProfile::Vim] {
            let entries = entries_for_window(&profile, "hunk-edit");
            assert!(
                entries
                    .iter()
                    .any(|e| e.description.contains("apply edited hunk")),
                "missing save action in {profile:?} hunk-edit"
            );
            assert!(
                entries.iter().any(|e| e.description.contains("close")),
                "missing close action in {profile:?} hunk-edit"
            );
        }
    }

    #[test]
    fn describe_has_finalize_abort_help() {
        let entries = entries_for_window(&KeymapProfile::Magit, "describe");
        let keys: Vec<&str> = entries.iter().map(|e| e.key).collect();
        assert!(
            entries.iter().any(|e| e.key == "Ctrl-c Ctrl-c"),
            "missing finalize key: {keys:?}"
        );
        assert!(
            entries.iter().any(|e| e.key == "Ctrl-c Ctrl-k"),
            "missing abort key: {keys:?}"
        );
        assert!(keys.contains(&"?"), "missing help key: {keys:?}");
    }

    #[test]
    fn diff_window_has_describe_key() {
        for (profile, keys) in [
            (KeymapProfile::Magit, &["c w"][..]),
            (KeymapProfile::Vim, &["c w", "dd"][..]),
        ] {
            let entries = entries_for_window(&profile, "diff");
            for key in keys {
                assert!(
                    entries
                        .iter()
                        .any(|e| e.key == *key && e.action == "badjuju.describe"),
                    "missing `{key}` describe in {profile:?} diff window"
                );
            }
        }
    }

    #[test]
    fn none_profile_returns_empty_entries() {
        assert!(entries_for_window(&KeymapProfile::None, "status").is_empty());
    }

    #[test]
    fn profile_from_str_round_trips() {
        assert_eq!("magit".parse::<KeymapProfile>(), Ok(KeymapProfile::Magit));
        assert_eq!("vim".parse::<KeymapProfile>(), Ok(KeymapProfile::Vim));
        assert_eq!("none".parse::<KeymapProfile>(), Ok(KeymapProfile::None));
        assert!("dvorak".parse::<KeymapProfile>().is_err());
        assert!("".parse::<KeymapProfile>().is_err());
    }

    #[test]
    fn vim_profile_status_contains_two_letter_verbs() {
        let keys = keys_for(&KeymapProfile::Vim, "status");
        for key in [
            "nn", "ll", "ff", "pp", "PP", "uu", "ss", "UU", "bb", "rr", "ee", "dd", "D", "aa", "R",
            "q", "?", "Tab",
        ] {
            assert!(
                has_key_prefix(&keys, key),
                "missing key `{key}` in vim status: {keys:?}"
            );
        }
    }

    #[test]
    fn vim_profile_log_contains_two_letter_verbs() {
        let keys = keys_for(&KeymapProfile::Vim, "log");
        for key in ["bb", "rr", "ee", "dd", "D", "aa", "R", "q", "?"] {
            assert!(
                has_key_prefix(&keys, key),
                "missing key `{key}` in vim log: {keys:?}"
            );
        }
    }

    #[test]
    fn vim_entries_for_status_nonempty() {
        let entries = entries_for_window(&KeymapProfile::Vim, "status");
        assert!(
            !entries.is_empty(),
            "vim profile should have status entries"
        );
    }

    /// Every action keymap.rs lists must be a command the server actually
    /// registers (stale `badjuju.rebase` / `badjuju.squash.cancel` entries
    /// once survived the commands being removed).
    #[test]
    fn every_action_is_a_registered_server_command() {
        for table in [MAGIT_ENTRIES, VIM_ENTRIES] {
            for e in table {
                // Pseudo-actions: close, editor-native, and the describe-buffer
                // actions that are implemented purely client-side.
                let client_side = [
                    "",
                    "(editor)",
                    "badjuju.describe.finalize",
                    "badjuju.describe.abort",
                ];
                if client_side.contains(&e.action) {
                    continue;
                }
                assert!(
                    crate::server::COMMANDS.contains(&e.action),
                    "keymap entry `{}` uses unregistered server command `{}`",
                    e.key,
                    e.action
                );
            }
        }
    }
}

/// Static drift check between this file (the source of truth for every
/// client's keybindings and the `?` help popup) and the VS Code client's
/// hand-written `contributes.keybindings` in `clients/vscode/package.json`.
///
/// For each profile (magit, vim) and window (status, log, diff, describe,
/// squash) the two sides are compared after normalising keys to VS Code
/// syntax and mapping each server action to the VS Code command id (+ args)
/// that implements it. Missing, extra and mismatched bindings are all
/// reported. Editing either side without the other fails this test.
#[cfg(test)]
mod vscode_drift {
    use super::*;
    use serde_json::{Value, json};
    use std::collections::{BTreeMap, BTreeSet};

    /// `package.json` is embedded so cargo reruns the test when it changes.
    const PACKAGE_JSON: &str = include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../clients/vscode/package.json"
    ));

    const WINDOWS: [&str; 5] = ["status", "log", "diff", "describe", "squash"];

    /// keymap.rs entries that VS Code deliberately does NOT bind, as
    /// `(profile, window, keymap.rs key, reason)`. The check fails if one of
    /// these is bound in `package.json` (so the list cannot go stale) or no
    /// longer exists in keymap.rs.
    const KNOWN_UNSUPPORTED: &[(&str, &str, &str, &str)] = &[
        (
            "magit",
            "status",
            "l f",
            "#68: no VS Code command wraps badjuju.log.file yet",
        ),
        (
            "vim",
            "status",
            "l f",
            "#68: no VS Code command wraps badjuju.log.file yet",
        ),
        (
            "vim",
            "status",
            "d",
            "VS Code fires a bound single key `d` immediately, which would make the `d d` (describe) chord unreachable",
        ),
        (
            "vim",
            "log",
            "d",
            "VS Code fires a bound single key `d` immediately, which would make the `d d` (describe) chord unreachable",
        ),
    ];

    /// `(profile, window, VS Code key)`.
    type Slot = (String, String, String);

    fn profiles() -> [(&'static str, KeymapProfile); 2] {
        [("magit", KeymapProfile::Magit), ("vim", KeymapProfile::Vim)]
    }

    // ---- key normalisation ------------------------------------------------

    fn single_key(c: char) -> String {
        match c {
            '?' => "shift+/".to_string(),
            c if c.is_ascii_uppercase() => format!("shift+{}", c.to_ascii_lowercase()),
            c => c.to_string(),
        }
    }

    /// keymap.rs key notation -> VS Code chord string.
    /// `L` -> `shift+l`, `?` -> `shift+/`, `Ctrl-c Ctrl-c` -> `ctrl+c ctrl+c`,
    /// `Tab` -> `tab`, `RET` -> `enter`, `Ctrl-RET` -> `ctrl+enter`, vim
    /// `uu` -> `u u`, `UU` -> `shift+u shift+u`, `bb c` -> `b b c`.
    fn keymap_key_to_vscode(key: &str) -> String {
        let mut chords: Vec<String> = Vec::new();
        for token in key.split_whitespace() {
            let (ctrl, base) = match token.strip_prefix("Ctrl-") {
                Some(rest) => ("ctrl+", rest),
                None => ("", token),
            };
            match base {
                "Tab" => chords.push(format!("{ctrl}tab")),
                "RET" => chords.push(format!("{ctrl}enter")),
                _ if !ctrl.is_empty() => {
                    chords.push(format!("{ctrl}{}", base.to_ascii_lowercase()))
                }
                _ => chords.extend(base.chars().map(single_key)),
            }
        }
        chords.join(" ")
    }

    /// package.json key -> canonical form. VS Code key names are
    /// case-insensitive (`"L"` is plain `l`), so this lowercases; modifier
    /// order is canonicalised.
    fn canonical_vscode_key(key: &str) -> String {
        key.split_whitespace()
            .map(|chord| {
                let lower = chord.to_ascii_lowercase();
                let mut parts: Vec<&str> = lower.split('+').collect();
                let base = parts.pop().unwrap_or_default().to_string();
                let rank = |m: &str| match m {
                    "ctrl" => 0,
                    "shift" => 1,
                    "alt" => 2,
                    _ => 3,
                };
                parts.sort_by_key(|m| rank(m));
                parts.push(&base);
                parts.join("+")
            })
            .collect::<Vec<_>>()
            .join(" ")
    }

    // ---- action -> VS Code command ---------------------------------------

    fn target(command: &str, args: Option<Value>) -> String {
        match args {
            Some(args) => format!("{command} {args}"),
            None => command.to_string(),
        }
    }

    /// The VS Code command id (+ args) that implements keymap.rs entry
    /// `(action, key)` in `window`.
    fn vscode_target(action: &str, key: &str, window: &str) -> Result<String, String> {
        // Last chord token: selects the sub-action of chorded entries
        // (`b c`, `bb c`, `r s`, `rr A`, ...).
        let last = key.split_whitespace().last().unwrap_or_default();
        let t = |command: &str| Ok(target(command, None));
        match action {
            "badjuju.new" => t("badjuju.new.open"),
            "badjuju.log" => t("badjuju.log.open"),
            "badjuju.describe" => t("badjuju.describe.open"),
            "badjuju.diff" => t("badjuju.diff.cursor"),
            "badjuju.diff.commit" => t("badjuju.diff.cursor.commit"),
            "badjuju.edit" => t("badjuju.edit.cursor"),
            "badjuju.abandon" => t("badjuju.abandon.cursor"),
            "badjuju.refresh" => t("badjuju.refresh.open"),
            "badjuju.help" => t("badjuju.help.open"),
            "badjuju.fetch" => t("badjuju.fetch.run"),
            "badjuju.undo" => t("badjuju.undo.open"),
            "badjuju.unsquash" => t("badjuju.unsquash.file"),
            "badjuju.squash" => t("badjuju.squash.file"),
            "badjuju.squash.commit" => t("badjuju.squash.commit.cursor"),
            "badjuju.squash.toggle" => t("badjuju.squash.toggle.cursor"),
            "badjuju.squash.edit_hunk" => t("badjuju.squash.edit_hunk.cursor"),
            "badjuju.squash.select_all" => t("badjuju.squash.select_all.run"),
            "badjuju.squash.select_none" => t("badjuju.squash.select_none.run"),
            "badjuju.cancel" => t("badjuju.cancel.run"),
            "badjuju.describe.finalize" => t("badjuju.describe.finalize"),
            "badjuju.describe.abort" => t("workbench.action.revertAndCloseActiveEditor"),
            // Planned wrapper command, tracked in #68; see KNOWN_UNSUPPORTED.
            "badjuju.log.file" => t("badjuju.logFile.open"),
            "badjuju.push" => {
                if key.ends_with('P') {
                    t("badjuju.push.forceWithLease")
                } else {
                    t("badjuju.push.normal")
                }
            }
            "badjuju.bookmark" => {
                let sub = match last {
                    "c" => "create",
                    "m" => "move",
                    "d" => "delete",
                    "t" => "track",
                    "f" => "forget",
                    other => return Err(format!("unknown bookmark sub-key `{other}`")),
                };
                Ok(target(
                    "badjuju.bookmark.prompt",
                    Some(json!({ "subAction": sub })),
                ))
            }
            "badjuju.rebase.source" => {
                let mode = match last {
                    "s" => "source",
                    "r" => "revisions",
                    "b" => "branch",
                    other => return Err(format!("unknown rebase source sub-key `{other}`")),
                };
                Ok(target(
                    "badjuju.rebase.source.cursor",
                    Some(json!({ "mode": mode })),
                ))
            }
            "badjuju.rebase.commit" => {
                let insert = match last {
                    "o" => "onto",
                    "A" => "after",
                    "B" => "before",
                    other => return Err(format!("unknown rebase destination sub-key `{other}`")),
                };
                Ok(target(
                    "badjuju.rebase.commit.cursor",
                    Some(json!({ "insert": insert })),
                ))
            }
            // Empty action = close the buffer.
            "" => t("workbench.action.closeActiveEditor"),
            // Editor-native behaviour.
            "(editor)" => match (key, window) {
                ("Tab", _) => t("editor.toggleFold"),
                ("RET", "diff") => t("editor.action.revealDefinition"),
                ("RET", _) => t("badjuju.ret.dispatch"),
                ("Ctrl-RET", _) => t("editor.action.goToImplementation"),
                _ => Err("no VS Code command known for this `(editor)` entry".to_string()),
            },
            other => Err(format!(
                "no VS Code command mapped for server action `{other}` (add it to vscode_target)"
            )),
        }
    }

    // ---- the two sides ----------------------------------------------------

    struct Expected {
        targets: BTreeSet<String>,
        /// Human-readable origin, e.g. `"UU" = badjuju.undo`.
        origins: BTreeSet<String>,
    }

    fn expected_bindings(errors: &mut Vec<String>) -> BTreeMap<Slot, Expected> {
        let mut out: BTreeMap<Slot, Expected> = BTreeMap::new();
        for (pname, profile) in profiles() {
            for window in WINDOWS {
                for e in entries_for_window(&profile, window) {
                    // `(save)` etc. are pseudo-keys, not keystrokes.
                    if e.key.starts_with('(') {
                        continue;
                    }
                    let target = match vscode_target(e.action, e.key, window) {
                        Ok(t) => t,
                        Err(msg) => {
                            errors.push(format!(
                                "[{pname}/{window}] keymap.rs `{}` ({}): {msg}",
                                e.key, e.action
                            ));
                            continue;
                        }
                    };
                    let slot = (
                        pname.to_string(),
                        window.to_string(),
                        keymap_key_to_vscode(e.key),
                    );
                    let entry = out.entry(slot).or_insert_with(|| Expected {
                        targets: BTreeSet::new(),
                        origins: BTreeSet::new(),
                    });
                    entry.targets.insert(target);
                    entry.origins.insert(format!("{:?} = {}", e.key, e.action));
                }
            }
        }
        out
    }

    /// Extract the substring of `s` between `prefix` and the next `terminator`.
    fn between<'a>(s: &'a str, prefix: &str, terminator: &str) -> Option<&'a str> {
        let rest = &s[s.find(prefix)? + prefix.len()..];
        Some(&rest[..rest.find(terminator)?])
    }

    fn parse_when(when: &str) -> Result<(String, String), String> {
        let profile = between(when, "badjuju.keymapProfile == '", "'")
            .ok_or("`when` has no `badjuju.keymapProfile == '...'` clause")?
            .to_string();
        let window = if let Some(name) = between(when, "resourceFilename == '", ".jujutsu'") {
            name.to_string()
        } else if when.contains("resourceScheme == 'badjuju-diff'") {
            "diff".to_string()
        } else if when.contains("resourcePath") && when.contains("squash") {
            "squash".to_string()
        } else {
            return Err("`when` does not select a window (resourceFilename / resourceScheme / resourcePath)".to_string());
        };
        Ok((profile, window))
    }

    fn actual_bindings(errors: &mut Vec<String>) -> BTreeMap<Slot, BTreeSet<String>> {
        let pkg: Value = serde_json::from_str(PACKAGE_JSON).expect("package.json is valid JSON");
        let bindings = pkg["contributes"]["keybindings"]
            .as_array()
            .expect("package.json has contributes.keybindings");
        let mut out: BTreeMap<Slot, BTreeSet<String>> = BTreeMap::new();
        for b in bindings {
            let (Some(key), Some(command), Some(when)) =
                (b["key"].as_str(), b["command"].as_str(), b["when"].as_str())
            else {
                errors.push(format!(
                    "package.json keybinding lacks key/command/when: {b}"
                ));
                continue;
            };
            let (profile, window) = match parse_when(when) {
                Ok(pw) => pw,
                Err(msg) => {
                    errors.push(format!("package.json `{key}` -> {command}: {msg}"));
                    continue;
                }
            };
            let args = b.get("args").cloned();
            out.entry((profile, window, canonical_vscode_key(key)))
                .or_default()
                .insert(target(command, args));
        }
        out
    }

    fn unsupported_slots() -> BTreeMap<Slot, &'static str> {
        KNOWN_UNSUPPORTED
            .iter()
            .map(|(p, w, key, reason)| {
                (
                    (p.to_string(), w.to_string(), keymap_key_to_vscode(key)),
                    *reason,
                )
            })
            .collect()
    }

    // ---- comparison -------------------------------------------------------

    fn plain(set: &BTreeSet<String>) -> String {
        set.iter().cloned().collect::<Vec<_>>().join(", ")
    }

    fn join(set: &BTreeSet<String>) -> String {
        set.iter()
            .map(|s| format!("`{s}`"))
            .collect::<Vec<_>>()
            .join(", ")
    }

    /// Returns one human-readable line per discrepancy; empty when in sync.
    fn compare(
        expected: &BTreeMap<Slot, Expected>,
        actual: &BTreeMap<Slot, BTreeSet<String>>,
        unsupported: &BTreeMap<Slot, &str>,
    ) -> Vec<String> {
        let mut missing = Vec::new();
        let mut extra = Vec::new();
        let mut mismatched = Vec::new();
        let mut stale = Vec::new();

        for (slot, reason) in unsupported {
            let (p, w, k) = slot;
            if !expected.contains_key(slot) {
                stale.push(format!(
                    "[{p}/{w}] `{k}` is in KNOWN_UNSUPPORTED but keymap.rs has no such entry; remove it from the list"
                ));
            }
            if actual.contains_key(slot) {
                stale.push(format!(
                    "[{p}/{w}] `{k}` is in KNOWN_UNSUPPORTED ({reason}) but package.json binds it; remove it from the list"
                ));
            }
        }

        let slots: BTreeSet<&Slot> = expected.keys().chain(actual.keys()).collect();
        for slot in slots {
            if unsupported.contains_key(slot) {
                continue;
            }
            let (p, w, k) = slot;
            match (expected.get(slot), actual.get(slot)) {
                (Some(e), None) => missing.push(format!(
                    "[{p}/{w}] `{k}`: keymap.rs has {}; expected {}",
                    plain(&e.origins),
                    join(&e.targets)
                )),
                (None, Some(a)) => extra.push(format!(
                    "[{p}/{w}] `{k}`: package.json binds {} but keymap.rs has no such key",
                    join(a)
                )),
                (Some(e), Some(a)) if e.targets != *a => mismatched.push(format!(
                    "[{p}/{w}] `{k}` (keymap.rs {}): expected {}, package.json binds {}",
                    plain(&e.origins),
                    join(&e.targets),
                    join(a)
                )),
                _ => {}
            }
        }

        let mut report = Vec::new();
        for (title, lines) in [
            ("MISSING from package.json", missing),
            ("EXTRA in package.json (not in keymap.rs)", extra),
            ("MISMATCHED (same key, different command/args)", mismatched),
            ("STALE KNOWN_UNSUPPORTED entries", stale),
        ] {
            if !lines.is_empty() {
                report.push(format!("{title}:"));
                report.extend(lines.into_iter().map(|l| format!("  {l}")));
            }
        }
        report
    }

    #[test]
    fn vscode_keybindings_match_keymap() {
        let mut errors = Vec::new();
        let expected = expected_bindings(&mut errors);
        let actual = actual_bindings(&mut errors);
        let mut report = compare(&expected, &actual, &unsupported_slots());
        if !errors.is_empty() {
            report.push("UNRESOLVABLE entries:".to_string());
            report.extend(errors.into_iter().map(|e| format!("  {e}")));
        }
        assert!(
            report.is_empty(),
            "clients/vscode/package.json keybindings have drifted from server/src/keymap.rs \
             (keymap.rs is the source of truth).\n\
             Fix package.json, or change keymap.rs AND every client.\n\n{}\n",
            report.join("\n")
        );
    }

    // ---- the checker itself ----------------------------------------------

    #[test]
    fn key_normalisation() {
        for (keymap, vscode) in [
            ("L", "shift+l"),
            ("l", "l"),
            ("?", "shift+/"),
            ("=", "="),
            ("Ctrl-c Ctrl-c", "ctrl+c ctrl+c"),
            ("Ctrl-c Ctrl-k", "ctrl+c ctrl+k"),
            ("Tab", "tab"),
            ("RET", "enter"),
            ("Ctrl-RET", "ctrl+enter"),
            ("uu", "u u"),
            ("UU", "shift+u shift+u"),
            ("bb c", "b b c"),
            ("rr A", "r r shift+a"),
            ("r B", "r shift+b"),
        ] {
            assert_eq!(
                keymap_key_to_vscode(keymap),
                vscode,
                "keymap key {keymap:?}"
            );
        }
        assert_eq!(canonical_vscode_key("L"), "l");
        assert_eq!(canonical_vscode_key("Shift+Ctrl+N"), "ctrl+shift+n");
        assert_eq!(canonical_vscode_key("r  shift+A"), "r shift+a");
    }

    #[test]
    fn compare_reports_missing_extra_and_mismatched() {
        let slot = |k: &str| ("vim".to_string(), "status".to_string(), k.to_string());
        let exp = |origin: &str, target: &str| Expected {
            targets: BTreeSet::from([target.to_string()]),
            origins: BTreeSet::from([origin.to_string()]),
        };
        let expected = BTreeMap::from([
            (slot("u u"), exp("keymap.rs `uu`", "badjuju.unsquash.file")),
            (slot("n n"), exp("keymap.rs `nn`", "badjuju.new.open")),
        ]);
        let actual = BTreeMap::from([
            (
                slot("u u"),
                BTreeSet::from(["badjuju.undo.open".to_string()]),
            ),
            (
                slot("z z"),
                BTreeSet::from(["badjuju.new.open".to_string()]),
            ),
        ]);
        let report = compare(&expected, &actual, &BTreeMap::new()).join("\n");
        assert!(
            report.contains("MISSING") && report.contains("`n n`"),
            "{report}"
        );
        assert!(
            report.contains("EXTRA") && report.contains("`z z`"),
            "{report}"
        );
        assert!(
            report.contains("MISMATCHED") && report.contains("`u u`"),
            "{report}"
        );

        // Identical sides report nothing.
        let same: BTreeMap<Slot, BTreeSet<String>> = expected
            .iter()
            .map(|(s, e)| (s.clone(), e.targets.clone()))
            .collect();
        assert!(compare(&expected, &same, &BTreeMap::new()).is_empty());
    }

    #[test]
    fn compare_flags_stale_known_unsupported() {
        let slot = ("vim".to_string(), "status".to_string(), "l f".to_string());
        let expected = BTreeMap::new();
        let actual = BTreeMap::from([(slot.clone(), BTreeSet::from(["x".to_string()]))]);
        let unsupported = BTreeMap::from([(slot, "reason")]);
        let report = compare(&expected, &actual, &unsupported).join("\n");
        assert!(report.contains("STALE KNOWN_UNSUPPORTED"), "{report}");
    }
}
