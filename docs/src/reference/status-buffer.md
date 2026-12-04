# Status buffer

The status buffer lives at `.jj/badjuju/status.jujutsu` and is your
home base. It combines `jj status` with the working-copy stack (`jj
log` over a focused revset).

## Layout

```
STATUS:

<jj status output>

STACK: <revset expression>

<jj log output over STACK>
```

Press `?` in the buffer to see the active key bindings — they're
specific to each client, not embedded in the buffer.

### `STATUS:` section

Shows whether the working copy has changes, and the working-copy
commit (`@`) and its parent (`@-`). This is whatever `jj status`
prints, verbatim.

### `STACK:` section

The `STACK:` line is a revset expression — by default
`ancestors(reachable(@, mutable()), 2)`, which shows the working
copy, every commit you can still rewrite, and two layers of immutable
ancestors for context.

Some clients support `--stat` rendering server-side; when enabled, each
commit's line is followed by a per-file change summary.

## Generated commands

The server exposes these LSP commands, which clients map to keys or
menu entries:

| Command | What it does |
| ------- | ------------ |
| `badjuju.status` | (Re)write `status.jujutsu` and return its URI |
| `badjuju.refresh` | Re-run the command that produced the current buffer |
| `badjuju.new` | `jj new` (with optional cursor-target revision) |
| `badjuju.next` / `badjuju.prev` | Move `@` forward / back |
| `badjuju.edit` | Move `@` to the commit at the cursor |
| `badjuju.abandon` | Abandon the commit at the cursor (or `@`) |
| `badjuju.describe` | Open describe buffer for cursor commit |
| `badjuju.diff` | Open change diff for cursor commit |
| `badjuju.diff.commit` | Open commit diff for cursor commit |
| `badjuju.squash` | Squash file at cursor into parent |
| `badjuju.unsquash` | Unsquash file at cursor from parent |
| `badjuju.squash.commit` | Mark source / open squash window |
| `badjuju.rebase.source` | Mark rebase source (`--source`, `--revisions`, or `--branch`) |
| `badjuju.rebase.commit` | Execute pending rebase (`--destination`, `--insert-after`, or `--insert-before`) |
| `badjuju.cancel` | Clear any pending operation (squash or rebase) |
| `badjuju.undo` | `jj undo` |
| `badjuju.fetch` | `jj git fetch` |
| `badjuju.push` | `jj git push` (with optional `forceWithLease`) |
| `badjuju.bookmark` | Interactive bookmark manager |
| `badjuju.keymap` / `badjuju.help` | Show the active key map |
| `badjuju.version` | Display `badjuju` and `jj` versions |

See [Clients](../clients/index.md) for the per-editor key bindings
that invoke these commands.

## Cursor targeting

Cursor-driven actions (`edit`, `abandon`, `describe`, `diff`,
`squash`, `unsquash`, `rebase.source`, `rebase.commit`, `bookmark`)
read the cursor line and identify a commit or file:

- On a commit-header row (e.g. the line with `@  kpkzwvqm 909679d0
  …`), the target is that commit's change ID.
- On a file row in the `STATUS:` section, the target is that file
  relative to `@`.

If the cursor is on something else (a blank line, a section header),
most actions either operate on `@` as a sensible default or report
that no target was found.

## Visiting files

`RET` and `C-RET` open the file under the cursor, like Magit's
`magit-diff-visit-file` and `magit-diff-visit-worktree-file`. They
work on file rows, hunk headers, and hunk lines in the status, log,
diff, and squash buffers. In editors this is LSP *go to definition*
(`RET`) and *go to implementation* (`C-RET`); see your
[client's page](../clients/index.md) for the exact keys.

**`RET`** opens the file as it is in the revision the cursor is in:

| Cursor is on | Revision is `@` | Revision is anything else |
| ------------ | --------------- | ------------------------- |
| A file row, hunk header, or context / `+` line | The real working-tree file (editable), at the new-side line | A read-only snapshot pinned to that commit ID, at the new-side line |
| A `-` (removed) line, or a file the revision deleted | Read-only snapshot of the old side (`<rev>-`), at the old-side line | Read-only snapshot of the old side (`<rev>-`), at the old-side line |
| A commit-header row | Opens the change diff | Opens the change diff |
| A `JJ:` shortcut line (log buffer) | Applies the revset | Applies the revset |

Merge commits (two or more parents) have no single old side, so the
old-side rows fall back to the new side.

Snapshots are served as `badjuju-file://` virtual documents in VS Code
and Neovim. Clients without virtual documents (Helix, Kakoune, Emacs
file mode) get a copy under `.jj/badjuju/blobs/` instead.

**`C-RET`** always opens the working-tree file. When the cursor's
revision isn't `@`, Bad Juju follows the line through the changes
between that revision and `@`; if the line was changed or removed
since, you land on the nearest surviving line. If the file doesn't
exist on disk, you get the error `<path> is not present in the working
copy`.

## Auto-refresh

Open status buffers refresh automatically whenever a `jj` operation
runs — whether it came from Bad Juju, a different editor, or a
terminal `jj` invocation. The server watches the op log for new
heads and pushes updated content to every open client.

## Folding

Some clients (notably Neovim and Emacs) open the status buffer fully
folded by default, with the `WORKING COPY CHANGES` and `PARENT
CHANGES` sections expanded. Use the editor's fold key (`TAB` in
Emacs, `za` in Neovim) to toggle individual sections.

Folds you open are preserved across auto-refresh: when the server
rewrites `status.jujutsu` after a `jj` operation, the buffer reloads
in place without re-collapsing.
