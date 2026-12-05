# Bad Juju — VS Code Extension

Editor integration for the [Jujutsu VCS](https://jj-vcs.github.io/jj/) via the Bad Juju LSP server.

## Commands

Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and type `jj` to find all Bad Juju commands.

| Command ID                      | Command Palette name                                   | Description                                                     |
| ------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------- |
| `badjuju.status.open`           | jj: Status                                             | Open the working copy status and change stack                   |
| `badjuju.log.open`              | jj: Open log                                           | Open the revision log                                           |
| `badjuju.describe.open`         | jj: Describe working copy                              | Edit the current commit message                                 |
| `badjuju.new.open`              | jj: New commit                                         | Create a new empty change (`jj new`)                            |
| `badjuju.next.open`             | jj: Move working copy forward (jj next)                | Move @ to the next child change                                 |
| `badjuju.next.edit`             | jj: Edit next change in place (jj next --edit)         | Edit the next change in place                                   |
| `badjuju.prev.open`             | jj: Move working copy back (jj prev)                   | Move @ to the previous parent change                            |
| `badjuju.prev.edit`             | jj: Edit previous change in place (jj prev --edit)     | Edit the previous change in place                               |
| `badjuju.refresh.open`          | jj: Refresh                                            | Re-run the command behind the current buffer                    |
| `badjuju.undo.open`             | jj: Undo last operation (jj undo)                      | Undo the last jj operation                                      |
| `badjuju.fetch.run`             | jj: Git fetch                                          | Run `jj git fetch`                                              |
| `badjuju.push.normal`           | jj: Git push                                           | Run `jj git push`                                               |
| `badjuju.push.forceWithLease`   | jj: Git push --force-with-lease                        | Run `jj git push --force-with-lease`                            |
| `badjuju.edit.cursor`           | jj: Edit commit at cursor (move @)                     | Move @ to the commit under the cursor                           |
| `badjuju.abandon.cursor`        | jj: Abandon commit at cursor (or working copy)         | Abandon the commit under the cursor                             |
| `badjuju.diff.cursor`           | jj: Show diff for commit at cursor                     | Open the diff for the commit under the cursor                   |
| `badjuju.describe.finalize`     | jj: Finalize commit description (save and close)       | Save and close the describe buffer                              |
| `badjuju.squash.file`           | jj: Squash file at cursor into parent                  | Move the file under the cursor into its parent change           |
| `badjuju.unsquash.file`         | jj: Unsquash file at cursor from parent into child     | Pull the file under the cursor back from its parent             |
| `badjuju.toggleStat.open`       | jj: Toggle --stat on the status window's stack log     | Toggle file-count summary in the STACK section                  |
| `badjuju.rebase.prompt`         | jj: Rebase to destination                              | Prompt for a destination and rebase the commit under the cursor |
| `badjuju.bookmark.prompt`       | jj: Bookmark (create / move / delete / track / forget) | Interactive bookmark manager; pass `"create"`/`"move"`/`"delete"`/`"track"`/`"forget"` (or `{"subAction": ...}`) to skip the picker |
| `badjuju.log.applyShortcut`     | jj: Apply revset shortcut under cursor                 | Follow a revset shortcut link in the log buffer                 |
| `badjuju.help.open`             | jj: Show hotkey help                                   | Show the key binding cheat sheet for the current buffer         |
| `badjuju.version.open`          | jj: Show version                                       | Display the server and jj versions                              |
| `badjuju.restartLanguageServer` | jj: Restart Language Server                            | Restart the Bad Juju LSP server                                 |

## Keymaps

Bad Juju ships two built-in keymap profiles, controlled by the `badjuju.keymapProfile` setting. The **`magit` profile is the default**.

These bindings are exactly what the in-buffer `?` help lists. They are defined in `server/src/keymap.rs`, the source of truth shared by every client; `contributes.keybindings` in this extension's `package.json` must match it. A test in `keymap.rs` (run by `redo server/check` and `redo server/test`) fails when the two disagree.

Keys are listed as typed: `S` means Shift+S, and `r s` means press `r`, then `s`.

### `magit` profile (default) — single-key bindings and short chords

Inspired by Magit/Lazygit conventions.

#### `status.jujutsu`

| Key                                   | Action                                                       |
| ------------------------------------- | ------------------------------------------------------------ |
| `R`                                   | Refresh                                                      |
| `n`                                   | New commit                                                   |
| `L`                                   | Open log                                                     |
| `f` / `p` / `P`                       | Git fetch / push / push --force-with-lease                   |
| `e`                                   | Edit commit at cursor (move @)                               |
| `b c` / `b m` / `b d` / `b t` / `b f` | Bookmark: create / move / delete / track / forget            |
| `r s` / `r r` / `r b`                 | Mark rebase source (`--source` / `--revisions` / `--branch`) |
| `r o` / `r A` / `r B`                 | Execute rebase (onto / insert-after / insert-before)         |
| `d`                                   | Diff change at cursor (updates on amend)                     |
| `D`                                   | Diff commit at cursor (pinned)                               |
| `=`                                   | Diff change at cursor (alias for `d`)                        |
| `c w`                                 | Reword (describe) commit at cursor                           |
| `c n`                                 | New child commit                                             |
| `s`                                   | Select squash source or destination (two-step)               |
| `S`                                   | Squash file at cursor into parent                            |
| `x`                                   | Cancel pending operation (squash or rebase)                  |
| `u`                                   | Unsquash file at cursor from parent into child               |
| `U`                                   | Undo                                                         |
| `a`                                   | Abandon commit at cursor                                     |
| `Enter`                               | Visit file at cursor (go to definition): working-tree file on `@`, read-only snapshot otherwise; commit rows open the diff |
| `Ctrl+Enter`                          | Visit the working-tree file at cursor (go to implementation) |
| `Tab`                                 | Toggle fold                                                  |
| `q`                                   | Close window                                                 |
| `?`                                   | Show key binding help                                        |

`l f` (log for file at cursor) is listed by `?` help but not bound in VS Code yet (tracked in [#68](https://github.com/jennings/badjuju/issues/68)).

#### `log.jujutsu`

| Key                                   | Action                                                            |
| ------------------------------------- | ----------------------------------------------------------------- |
| `R`                                   | Refresh                                                           |
| `e`                                   | Edit commit at cursor (move @)                                    |
| `b c` / `b m` / `b d` / `b t` / `b f` | Bookmark: create / move / delete / track / forget                 |
| `r s` / `r r` / `r b`                 | Mark rebase source (`--source` / `--revisions` / `--branch`)      |
| `r o` / `r A` / `r B`                 | Execute rebase (onto / insert-after / insert-before)              |
| `d` / `D` / `=`                       | Diff change / diff commit (pinned) / diff change (alias for `d`)  |
| `c w` / `c n`                         | Reword commit at cursor / new child commit                        |
| `s`                                   | Select squash source or destination (two-step)                    |
| `x`                                   | Cancel pending operation (squash or rebase)                       |
| `U`                                   | Undo                                                              |
| `a`                                   | Abandon commit at cursor                                          |
| `Enter`                               | Apply revset shortcut on a `JJ:` line, otherwise visit file / diff at cursor (go to definition) |
| `Ctrl+Enter`                          | Visit the working-tree file at cursor (go to implementation) |
| `q`                                   | Close window                                                      |
| `?`                                   | Show key binding help                                             |

#### `diff.jujutsu`

| Key          | Action                                                  |
| ------------ | ------------------------------------------------------- |
| `c w`        | Describe (reword) the diff's commit                     |
| `R`     | Refresh               |
| `Enter` | Visit file at cursor (go to definition) |
| `Ctrl+Enter` | Visit the working-tree file at cursor (go to implementation) |
| `q`     | Close window          |
| `?`     | Show key binding help |

#### Squash window (`.jj/badjuju/squash/*.jujutsu`)

| Key   | Action                                            |
| ----- | ------------------------------------------------- |
| `s`   | Toggle hunk / file between SELECTED and REMAINING |
| `e`   | Edit hunk before squashing                        |
| `a`   | Select all changes                                |
| `A`   | Deselect all changes                              |
| `u`   | Undo                                              |
| `Tab` | Toggle fold                                       |
| `q`   | Close window                                      |

#### `describe.jujutsu`

| Key             | Action                           |
| --------------- | -------------------------------- |
| `Ctrl+C Ctrl+C` | Finalize commit (save and close) |
| `Ctrl+C Ctrl+K` | Abort (close without saving)     |
| `?`             | Show key binding help            |

---

### `vim` profile — two-letter verb chords

Inspired by Fugitive-style bindings. Most actions use doubled letters (`n n`, `d d`, etc.) to keep single keys free for text navigation; chorded sub-actions follow the doubled prefix (`b b c`, `r r s`).

#### `status.jujutsu`

| Key                                             | Action                                                       |
| ----------------------------------------------- | ------------------------------------------------------------ |
| `R`                                             | Refresh                                                      |
| `n n`                                           | New commit                                                   |
| `l l`                                           | Open log                                                     |
| `f f` / `p p` / `P P`                           | Git fetch / push / push --force-with-lease                   |
| `e e`                                           | Edit commit at cursor (move @)                               |
| `b b c` / `b b m` / `b b d` / `b b t` / `b b f` | Bookmark: create / move / delete / track / forget            |
| `r r s` / `r r r` / `r r b`                     | Mark rebase source (`--source` / `--revisions` / `--branch`) |
| `r r o` / `r r A` / `r r B`                     | Execute rebase (onto / insert-after / insert-before)         |
| `d d`                                           | Describe commit at cursor                                    |
| `c w` / `c n`                                   | Reword commit at cursor / new child commit                   |
| `D`                                             | Diff commit at cursor (pinned)                               |
| `=`                                             | Diff change at cursor                                        |
| `s s`                                           | Select squash source or destination (two-step)               |
| `S S`                                           | Squash file at cursor into parent                            |
| `x`                                             | Cancel pending operation (squash or rebase)                  |
| `u u`                                           | Unsquash file at cursor from parent into child               |
| `U U`                                           | Undo                                                         |
| `a a`                                           | Abandon commit at cursor                                     |
| `Enter`                                         | Visit file at cursor (go to definition): working-tree file on `@`, read-only snapshot otherwise; commit rows open the diff |
| `Ctrl+Enter`                                    | Visit the working-tree file at cursor (go to implementation) |
| `Tab`                                           | Toggle fold (Normal mode)                                    |
| `q`                                             | Close window                                                 |
| `?`                                             | Show key binding help                                        |

Two entries in the `?` help are not bound in VS Code: `l f` (log for file at cursor, tracked in [#68](https://github.com/jennings/badjuju/issues/68)) and the single `d` (diff change at cursor). VS Code fires a bound single key immediately, so binding `d` would make the `d d` chord unreachable; use `=` (or `D` for the pinned commit diff) instead.

#### `log.jujutsu`

| Key                                             | Action                                                            |
| ----------------------------------------------- | ----------------------------------------------------------------- |
| `R`                                             | Refresh                                                           |
| `e e`                                           | Edit commit at cursor (move @)                                    |
| `b b c` / `b b m` / `b b d` / `b b t` / `b b f` | Bookmark: create / move / delete / track / forget                 |
| `r r s` / `r r r` / `r r b`                     | Mark rebase source (`--source` / `--revisions` / `--branch`)      |
| `r r o` / `r r A` / `r r B`                     | Execute rebase (onto / insert-after / insert-before)              |
| `d d`                                           | Describe commit at cursor                                         |
| `c w` / `c n`                                   | Reword commit at cursor / new child commit                        |
| `D` / `=`                                       | Diff commit (pinned) / diff change                                |
| `s s`                                           | Select squash source or destination (two-step)                    |
| `x`                                             | Cancel pending operation (squash or rebase)                       |
| `U U`                                           | Undo                                                              |
| `a a`                                           | Abandon commit at cursor                                          |
| `Enter`                                         | Apply revset shortcut on a `JJ:` line, otherwise visit file / diff at cursor (go to definition) |
| `Ctrl+Enter`                                    | Visit the working-tree file at cursor (go to implementation) |
| `q`                                             | Close window                                                      |
| `?`                                             | Show key binding help                                             |

#### `diff.jujutsu`

| Key             | Action                                                  |
| --------------- | ------------------------------------------------------- |
| `d d` / `c w`   | Describe (reword) the diff's commit                     |
| `R`             | Refresh                                                 |
| `Enter`         | Visit file at cursor (go to definition)                 |
| `Ctrl+Enter`    | Visit the working-tree file at cursor (go to implementation) |
| `q`             | Close window                                            |
| `?`             | Show key binding help                                   |

#### Squash window and `describe.jujutsu`

Same bindings as the `magit` profile (see above).

`badjuju.next.open`, `badjuju.next.edit`, `badjuju.prev.open` and `badjuju.prev.edit` are Command Palette commands only; no profile binds them to a key.

---

### `none` profile — no built-in keymaps

Set `badjuju.keymapProfile` to `"none"` to disable all built-in hotkeys and define your own using the command IDs in the [Commands](#commands) table above.

## Auto-refresh

Bad Juju automatically refreshes open status, log, and diff buffers when a `jj` operation runs outside VS Code (a terminal `jj new`, `jj describe`, etc.). There is no need to manually trigger a refresh after external mutations.

## Settings

### `badjuju.binaryPath`

Path to the `jj` binary. Leave blank to use `jj` on your `PATH`.

This is passed to the LSP server at startup via `initializationOptions`.

### `badjuju.defaultLogRevset`

Revset expression used when opening the log with `badjuju.log.open`. Leave blank to use jj's default (typically `@ | ancestors(@, 2)`).

Example: `"ancestors(reachable(@, mutable()), 5)"` to show the 5 most recent mutable ancestors.

### `badjuju.keymapProfile`

Hotkey profile applied to `status.jujutsu`, `log.jujutsu`, `diff.jujutsu`, and `describe.jujutsu` buffers.

- `"magit"` **(default)** — single-key bindings inspired by Magit/Lazygit
- `"vim"` — two-letter verb chords inspired by Fugitive
- `"none"` — disables all built-in hotkeys so you can define your own

## Testing

> No `redo` installed? Run `./do <target>` instead of `redo <target>`
> anywhere in this document. The repo ships `./do` as a self-contained
> shell-script fallback.

`redo clients/vscode/test` is the supported entry point. It builds the bundled extension (including the `badjuju` server binary) via `redo-ifchange all`, compiles the TypeScript test sources, and launches a headless VS Code with mocha. Running `pnpm vscode-test` directly will skip the build step and may run against a stale `badjuju` on `PATH` — leading to confusing failures (e.g. the extension falls back to the legacy `diff.jujutsu` format when the bundled binary supports virtual diffs).

Unit tests for the pure helpers in `src/lib/` run inside the same Electron suite and finish in under a second.

The suite runs against the VS Code version pinned as `VSCODE_VERSION` in `.vscode-test.mjs`, not the current stable release, so an upstream VS Code release can't break it. To move to a newer VS Code, bump that constant (and `@vscode/test-electron` if the new build needs it) and rerun `redo clients/vscode/test`. The test tooling requires Node.js 22 or newer.

E2E suites share one jj repo (created by `.vscode-test.mjs`). Start every suite with `useIsolatedRepo()` from `src/test/fixtures.ts`: it waits for the language server, closes editors before each test, and `jj op restore`s the repo after each test and after the suite, so tests can't depend on each other's leftovers. Don't sleep for a fixed time to let something happen. Wait for the effect with `waitFor`, `waitForActiveEditor`, `waitForDocText`, or `waitForJj`, which fail with a message naming what they waited for. `quietPeriod` is only for asserting that something does *not* happen. Stub prompts with `useWindowStubs()`.

Run commands under test with `run(id, ...args)` from the fixtures, not `vscode.commands.executeCommand`. `run` records the id, and a root-level hook in `src/test/suite/coverage.test.ts` fails a full run if any client command (everything in `contributes.commands`, plus `badjuju.client.bookmarkPrompt`) was never run and isn't listed in `src/test/uncovered-commands.ts`. It also fails if a listed command now has a test, so that list only shrinks. Runs filtered with `--grep` skip the check.

## Building

`redo clients/vscode/all` builds the extension with the server binary for the host platform.

To produce a non-host VSIX with `redo clients/vscode/all`, set the `TARGET` env var to a Rust target triple (e.g. `TARGET=x86_64-unknown-linux-gnu`); install it with `rustup target add <triple>` first.

### Installing locally

`redo clients/vscode/install` builds the VSIX for the host platform and installs it into VS Code via `code --install-extension --force`. The `code` CLI must be on your `PATH` (in VS Code: `Cmd/Ctrl+Shift+P` → *Shell Command: Install 'code' command in PATH*).

### Packaging for all platforms

`redo clients/vscode/pack` cross-compiles the server and produces one VSIX per platform: `linux-x64`, `linux-arm64`, `linux-armhf`, `darwin-arm64`, `win32-x64`, `win32-arm64`. The output VSIXs land in `clients/vscode/`.

Required toolchain (one-time setup):

```sh
brew install zig                  # or your distro's zig package
cargo install cargo-zigbuild
```

Rust targets are added automatically by the script via `rustup target add`.
