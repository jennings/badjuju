exec >&2
cargo fmt --manifest-path Cargo.toml --check
cargo clippy --manifest-path Cargo.toml -- -D warnings
# Static drift check: clients/vscode/package.json keybindings must match
# src/keymap.rs. Runs here (not just in `redo test`) so `redo check`/CI fail
# when either side changes alone.
cargo test --manifest-path Cargo.toml --lib keymap::vscode_drift
