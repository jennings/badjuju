# Diff buffer

Bad Juju produces diffs in two flavors, distinguished by URI scheme
(or filename, on file-based clients):

- **Change diff** — pinned to a change ID. Auto-refreshes when the
  change is amended. This is what `badjuju.diff` / `d` opens.
- **Commit diff** — pinned to an immutable commit ID. The view is
  frozen to that exact snapshot. Opened via `badjuju.diff.commit`
  (`D` in VS Code, Neovim, and Emacs).

## Filenames and URIs

| Mode | Virtual URI (VS Code, Neovim) | File-based (Helix) |
| ---- | ----------------------------- | ------------------ |
| Change | `badjuju-diff:///change/<id>` | `.jj/badjuju/diff-change-<12char>.jujutsu` |
| Commit | `badjuju-diff:///commit/<id>` | `.jj/badjuju/diff-commit-<12char>.jujutsu` |

The server detects whether the client supports virtual URIs (via
`initializationOptions.virtualDiffs: true`) and picks the delivery
mode accordingly:

- **Virtual-capable clients** (VS Code, Neovim) receive diff content
  through the LSP 3.18 `workspace/textDocumentContent` request — no
  file ever hits disk.
- **File-based clients** (Helix) get a real file under
  `.jj/badjuju/`.

After mutations to a change (`describe`, `new`, `squash`, etc.) the
server sends a `workspace/textDocumentContent/refresh` for every open
change-diff URI, or rewrites the on-disk file for file-based clients.
Commit diffs are never refreshed.

## Layout

```
CHANGE_ID: <change-id>        (COMMIT_ID: <commit-id> for a commit diff)

DESCRIPTION:

    <commit description, indented four spaces>

DIFF:

<jj diff -r <rev> --git output>
```

- **Header** — the change or commit ID the buffer is pinned to. Every
  command run from the buffer targets this revision, wherever the
  cursor is.
- **DESCRIPTION** — the full commit message, indented like `jj show`.
  A commit without one shows `(no description set)`. In a change diff
  it updates on every amend, including a reword; a commit diff keeps the
  description its commit had.
- **DIFF** — always git-format (unified) output, regardless of your
  `ui.diff-formatter` setting in jj's config.

Press `?` in the buffer to see the active key bindings.

## Highlighting

In VS Code, everything after `DIFF:` is highlighted with the built-in
diff grammar, so added, removed, hunk-header, and file-header lines
take your color theme's diff colors. Other clients don't apply diff
colors yet.

## Opening multiple diffs

Because each diff is keyed by ID, you can have any number of diff
buffers open simultaneously. Use this to compare two revisions:

```sh
# Helix example
hx "$(badjuju diff --revision abc)" "$(badjuju diff --revision def)"
```

In VS Code and Neovim you can open as many diffs as you like via the
command palette / `:JJDiff` — they all live as separate virtual URIs.

## Key bindings

The diff buffer has a minimal key map:

| Key | Action |
| --- | ------ |
| `c w` (vim profile: also `dd`) | Reword: open `describe.jujutsu` for the diffed revision |
| `R` | Refresh (re-runs `jj diff` for the same revision) |
| `q` | Close window |
| `?` | Show key binding help |

Rewording from a commit diff rewrites that commit, so jj gives it a new
commit ID; the pinned buffer keeps showing the old snapshot. Rewording
from a change diff refreshes the buffer with the new description.

`RET` / `C-RET` visit the file at the cursor: `RET` opens the file at
the diffed revision (the editable working-tree file if it's `@`, a
read-only snapshot otherwise; on `-` lines, the old side), and
`C-RET` always opens the working-tree file. Key names vary by client;
see [Visiting files](./status-buffer.md#visiting-files) for the full
behavior. Code
actions intentionally have no badjuju-specific binding in any client —
use your editor's native binding (`M-x eglot-code-actions` in Emacs,
`vim.lsp.buf.code_action` in Neovim, `Cmd+.` / `Ctrl+.` in VS Code).

## Auto-refresh

**Change diffs** auto-refresh whenever the change they target is
amended — by any operation, including ones triggered outside Bad
Juju. **Commit diffs** never refresh; they're frozen to their commit
ID.
