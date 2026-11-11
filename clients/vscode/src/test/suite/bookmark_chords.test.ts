import * as assert from "node:assert";
import * as vscode from "vscode";
import { jj, useIsolatedRepo, useWindowStubs } from "../fixtures";

// The magit/vim `b c`, `b m`, `b d`, `b t`, `b f` chord keybindings (see
// server/src/keymap.rs and the keymap drift check) invoke
// `badjuju.bookmark.prompt` with `{subAction}` args so the sub-action
// QuickPick is skipped. These tests drive the command exactly as a
// keybinding does; `executeCommand` resolves once the handler (including the
// server round trip) has finished, so no waiting is needed.
suite("E2E: bookmark sub-action chords", () => {
  const ctx = useIsolatedRepo();
  const stub = useWindowStubs();
  let quickPickCalls = 0;

  setup(() => {
    quickPickCalls = 0;
    stub({
      showQuickPick: async () => {
        quickPickCalls++;
        return undefined;
      },
    });
  });

  test("{subAction: 'create'} skips the QuickPick and creates the bookmark", async () => {
    const name = "e2e-chord-create";
    stub({ showInputBox: async () => name });
    await vscode.commands.executeCommand("badjuju.bookmark.prompt", {
      subAction: "create",
    });
    assert.strictEqual(quickPickCalls, 0, "QuickPick must be skipped");
    const bookmarks = jj(ctx.repoPath, ["bookmark", "list"]);
    assert.ok(
      bookmarks.includes(name),
      `Expected bookmark '${name}' to exist; got:\n${bookmarks}`,
    );
  });

  test("string sub-action 'delete' skips the QuickPick and deletes the bookmark", async () => {
    const name = "e2e-chord-delete";
    jj(ctx.repoPath, ["bookmark", "create", name, "-r@"]);
    stub({ showInputBox: async () => name });
    await vscode.commands.executeCommand("badjuju.bookmark.prompt", "delete");
    assert.strictEqual(quickPickCalls, 0, "QuickPick must be skipped");
    const bookmarks = jj(ctx.repoPath, ["bookmark", "list"]);
    assert.ok(
      !bookmarks.includes(name),
      `Expected bookmark '${name}' to be deleted; got:\n${bookmarks}`,
    );
  });

  test("unknown sub-action neither prompts nor mutates", async () => {
    const before = jj(ctx.repoPath, ["bookmark", "list"]);
    let inputCalls = 0;
    stub({
      showInputBox: async () => {
        inputCalls++;
        return "should-not-be-asked";
      },
      showInformationMessage: async () => undefined,
    });
    await vscode.commands.executeCommand("badjuju.bookmark.prompt", {
      subAction: "bogus",
    });
    assert.strictEqual(quickPickCalls, 0, "QuickPick must be skipped");
    assert.strictEqual(inputCalls, 0, "No name prompt for unknown sub-action");
    assert.strictEqual(jj(ctx.repoPath, ["bookmark", "list"]), before);
  });
});
