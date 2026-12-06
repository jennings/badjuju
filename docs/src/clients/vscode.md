# VS Code

The VS Code extension lives in `clients/vscode/` and is the most
feature-complete client today.

## Requirements

- VS Code (any recent version)
- `badjuju` server binary on your `PATH` (see [Getting
  Started](../getting-started.md#1-install-the-server))

## Installation

### From the marketplace

(Coming soon.) For now, build and install a local VSIX.

### Build a local VSIX

```sh
# From the repo root:
redo clients/vscode/install
```

This builds the VSIX for your platform and installs it via
`code --install-extension --force`. The `code` CLI must be on your
`PATH` — in VS Code, run **Shell Command: Install 'code' command in
PATH** from the Command Palette.

For other platforms or a packaged set of VSIXs:

```sh
# Single non-host VSIX
TARGET=x86_64-unknown-linux-gnu redo clients/vscode/all

# All platforms at once (requires zig + cargo-zigbuild)
redo clients/vscode/pack
```

## Commands

Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and type
`jj` to filter.

| Command ID | Palette name | Description |
| ---------- | ------------ | ----------- |
| `badjuju.status.open` | jj: Status | Open status / change stack |
| `badjuju.log.open` | jj: Open log | Open the revision log |
| `badjuju.describe.open` | jj: Describe working copy | Edit the current commit message |
| `badjuju.new.open` | jj: New commit | Create a new empty change |
| `badjuju.next.open` | jj: Move forward (jj next) | Move @ to next child |
| `badjuju.next.edit` | jj: Edit next in place | Edit next change in place |
| `badjuju.prev.open` | jj: Move back (jj prev) | Move @ to previous parent |
| `badjuju.prev.edit` | jj: Edit previous in place | Edit previous change in place |
| `badjuju.refresh.open` | jj: Refresh | Re-run the current buffer's command |
| `badjuju.undo.open` | jj: Undo last operation | Undo last jj op |
| `badjuju.fetch.run` | jj: Git fetch | Run `jj git fetch` |
| `badjuju.push.normal` | jj: Git push | Run `jj git push` |
| `badjuju.push.forceWithLease` | jj: Git push --force-with-lease | Force push with lease |
| `badjuju.edit.cursor` | jj: Edit commit at cursor | Move @ to commit under cursor |
| `badjuju.abandon.cursor` | jj: Abandon commit at cursor | Abandon commit under cursor |
| `badjuju.diff.cursor` | jj: Show diff for commit at cursor | Diff for commit under cursor |
| `badjuju.describe.finalize` | jj: Finalize commit description | Save and close describe buffer |
| `badjuju.squash.file` | jj: Squash file at cursor | Move file under cursor into parent |
| `badjuju.unsquash.file` | jj: Unsquash file at cursor | Pull file back from parent |
| `badjuju.rebase.source.cursor` | jj: Mark rebase source | Mark source + mode for two-step rebase |
| `badjuju.rebase.commit.cursor` | jj: Execute pending rebase | Execute rebase to commit at cursor |
| `badjuju.cancel.run` | jj: Cancel pending operation | Cancel pending squash or rebase |
| `badjuju.bookmark.prompt` | jj: Bookmark | Interactive bookmark manager |
| `badjuju.log.applyShortcut` | jj: Apply revset shortcut | Follow revset link in log |
| `badjuju.help.open` | jj: Show hotkey help | Cheat sheet for current buffer |
| `badjuju.version.open` | jj: Show version | Server and jj versions |
| `badjuju.restartLanguageServer` | jj: Restart Language Server | Restart the LSP |

## Keymap profiles

Set `badjuju.keymapProfile` to choose:

- `"magit"` (default) — single-key bindings
- `"vim"` — two-letter verb chords
- `"none"` — no built-in keymaps

The bindings below are the same ones the in-buffer `?` help lists. They
come from `server/src/keymap.rs`, the single source of truth shared by
every client; `clients/vscode/package.json` must match it, and a test in
`keymap.rs` (run by `redo server/test` and `redo server/check`) fails
when the two drift apart.

Keys are listed as typed: `S` means <kbd>Shift</kbd>+<kbd>S</kbd>, and
`r s` means press `r`, release, then press `s`.

### `magit` profile

#### `status.jujutsu`

| Key | Action |
| --- | ------ |
| `R` | Refresh |
| `n` | New commit |
| `L` | Open log |
| `f` / `p` / `P` | Fetch / push / force push |
| `e` | Edit commit at cursor (move `@`) |
| `b c` / `b m` / `b d` / `b t` / `b f` | Bookmark: create / move / delete / track / forget |
| `r s` / `r r` / `r b` | Mark rebase source (`--source` / `--revisions` / `--branch`) |
| `r o` / `r A` / `r B` | Execute rebase (onto / insert-after / insert-before) |
| `d` | Diff change at cursor (updates on amend) |
| `D` | Diff commit at cursor (pinned) |
| `=` | Diff change at cursor (alias for `d`) |
| `c w` | Reword (describe) commit at cursor |
| `c n` | New child commit |
| `s` | Select squash source or destination (two-step) |
| `S` | Squash file at cursor into parent |
| `x` | Cancel pending operation (squash or rebase) |
| `u` | Unsquash file at cursor |
| `U` | Undo |
| `a` | Abandon commit at cursor |
| `Enter` | Visit file at cursor (go to definition) — working-tree file on `@`, read-only snapshot otherwise; commit rows open the diff |
| `Ctrl+Enter` | Visit the working-tree file at cursor (go to implementation) |
| `Tab` | Toggle fold |
| `q` | Close |
| `?` | Help |

The `l f` chord (log for file at cursor) is listed by `?` help but is
not bound in VS Code yet; see
[#68](https://github.com/jennings/badjuju/issues/68).

#### `log.jujutsu`

| Key | Action |
| --- | ------ |
| `R` | Refresh |
| `e` | Edit commit at cursor (move `@`) |
| `b c` / `b m` / `b d` / `b t` / `b f` | Bookmark: create / move / delete / track / forget |
| `r s` / `r r` / `r b` | Mark rebase source (`--source` / `--revisions` / `--branch`) |
| `r o` / `r A` / `r B` | Execute rebase (onto / insert-after / insert-before) |
| `d` / `D` / `=` | Diff change / diff commit (pinned) / diff change (alias) |
| `c w` / `c n` | Reword commit at cursor / new child commit |
| `s` | Select squash source or destination (two-step) |
| `x` | Cancel pending operation (squash or rebase) |
| `U` | Undo |
| `a` | Abandon commit at cursor |
| `Enter` | Apply revset shortcut on a `JJ:` line, otherwise visit file / diff at cursor (go to definition) |
| `Ctrl+Enter` | Visit the working-tree file at cursor (go to implementation) |
| `q` | Close |
| `?` | Help |

#### `diff.jujutsu`

| Key | Action |
| --- | ------ |
| `c w` | Reword (describe) the diffed commit |
| `R` | Refresh |
| `Enter` | Visit file at cursor (go to definition) |
| `Ctrl+Enter` | Visit the working-tree file at cursor (go to implementation) |
| `q` | Close |
| `?` | Help |

#### Squash window (`.jj/badjuju/squash/*.jujutsu`)

| Key | Action |
| --- | ------ |
| `s` | Toggle hunk / file between SELECTED and REMAINING |
| `e` | Edit hunk before squashing |
| `a` | Select all changes |
| `A` | Deselect all changes |
| `u` | Undo |
| `Tab` | Toggle fold |
| `q` | Close |

#### `describe.jujutsu`

| Key | Action |
| --- | ------ |
| `Ctrl+C Ctrl+C` | Finalize commit (save and close) |
| `Ctrl+C Ctrl+K` | Abort (close without saving) |
| `?` | Help |

### `vim` profile

Doubled letters for most actions, so single keys stay free for text
navigation. Chorded sub-actions are typed after the doubled prefix
(`b b c`, `r r s`).

#### `status.jujutsu`

| Key | Action |
| --- | ------ |
| `R` | Refresh |
| `n n` | New commit |
| `l l` | Open log |
| `f f` / `p p` / `P P` | Fetch / push / force push |
| `e e` | Edit commit at cursor (move `@`) |
| `b b c` / `b b m` / `b b d` / `b b t` / `b b f` | Bookmark: create / move / delete / track / forget |
| `r r s` / `r r r` / `r r b` | Mark rebase source (`--source` / `--revisions` / `--branch`) |
| `r r o` / `r r A` / `r r B` | Execute rebase (onto / insert-after / insert-before) |
| `d d` | Describe commit at cursor |
| `c w` / `c n` | Reword commit at cursor / new child commit |
| `D` | Diff commit at cursor (pinned) |
| `=` | Diff change at cursor |
| `s s` | Select squash source or destination (two-step) |
| `S S` | Squash file at cursor into parent |
| `x` | Cancel pending operation (squash or rebase) |
| `u u` | Unsquash file at cursor |
| `U U` | Undo |
| `a a` | Abandon commit at cursor |
| `Enter` | Visit file at cursor (go to definition) — working-tree file on `@`, read-only snapshot otherwise; commit rows open the diff |
| `Ctrl+Enter` | Visit the working-tree file at cursor (go to implementation) |
| `Tab` | Toggle fold (Normal mode) |
| `q` | Close |
| `?` | Help |

Two keymap entries are listed by `?` help but not bound in VS Code:
`l f` (log for file at cursor, see
[#68](https://github.com/jennings/badjuju/issues/68)) and the single
`d` (diff change at cursor). VS Code fires a bound single key
immediately, so binding `d` would make the `d d` chord unreachable; use
`=` (or `D` for the pinned commit diff) instead.

#### `log.jujutsu`

| Key | Action |
| --- | ------ |
| `R` | Refresh |
| `e e` | Edit commit at cursor (move `@`) |
| `b b c` / `b b m` / `b b d` / `b b t` / `b b f` | Bookmark: create / move / delete / track / forget |
| `r r s` / `r r r` / `r r b` | Mark rebase source |
| `r r o` / `r r A` / `r r B` | Execute rebase |
| `d d` | Describe commit at cursor |
| `c w` / `c n` | Reword commit at cursor / new child commit |
| `D` / `=` | Diff commit (pinned) / diff change |
| `s s` | Select squash source or destination (two-step) |
| `x` | Cancel pending operation |
| `U U` | Undo |
| `a a` | Abandon commit at cursor |
| `Enter` | Apply revset shortcut on a `JJ:` line, otherwise visit file / diff at cursor (go to definition) |
| `Ctrl+Enter` | Visit the working-tree file at cursor (go to implementation) |
| `q` | Close |
| `?` | Help |

#### `diff.jujutsu`, squash window, and `describe.jujutsu`

Same bindings as the `magit` profile (squash window `Tab` only folds in
Normal mode). Diff buffers also accept `d d` to reword the diffed commit.

The palette-only commands `badjuju.next.open`, `badjuju.next.edit`,
`badjuju.prev.open` and `badjuju.prev.edit` have no default keybinding in
any profile.

## Settings

| Setting | Purpose |
| ------- | ------- |
| `badjuju.binaryPath` | Path to the `jj` binary; blank uses `PATH` |
| `badjuju.defaultLogRevset` | Default revset for `badjuju.log.open` |
| `badjuju.keymapProfile` | `magit`, `vim`, or `none` |

## Auto-refresh

Open status, log, and diff buffers auto-refresh when `jj` operations
happen — including ones triggered from a terminal outside VS Code.
