import * as assert from "node:assert";
import * as vscode from "vscode";
import {
  jj,
  quietPeriod,
  useIsolatedRepo,
  useWindowStubs,
  waitForActiveEditor,
  waitForDocText,
  waitForJj,
} from "../fixtures";

suite("E2E: prompted commands and config propagation", () => {
  const ctx = useIsolatedRepo();
  const stub = useWindowStubs();

  // --- badjuju.log.prompt ---

  test("badjuju.log.prompt: user-supplied revset is forwarded to server", async () => {
    stub({ showInputBox: async () => "@" });
    await vscode.commands.executeCommand("badjuju.log.prompt");
    const editor = await waitForActiveEditor(
      (u) => u.scheme === "badjuju-status" && u.path.endsWith("/log.jujutsu"),
      "log.jujutsu after log.prompt",
    );
    await waitForDocText(
      editor.document.uri,
      (t) => t.startsWith("REVSET: @"),
      "log header shows the prompted revset",
    );
  });

  test("badjuju.log.prompt: cancellation does not open a log editor", async () => {
    stub({ showInputBox: async () => undefined });
    await vscode.commands.executeCommand("badjuju.log.prompt");
    await quietPeriod(1_000, "a log editor opening after a cancelled prompt");
    const activeUri = vscode.window.activeTextEditor?.document.uri;
    assert.ok(
      !activeUri || !activeUri.path.endsWith("/log.jujutsu"),
      `Expected no log editor after cancellation, but found: ${activeUri?.toString()}`,
    );
  });

  // --- badjuju.bookmark.prompt ---

  test("badjuju.bookmark.prompt create: bookmark is created at @ revision", async () => {
    const bookmarkName = `e2e-bm-${Date.now()}`;
    stub({
      showQuickPick: async () => ({ label: "create" }),
      showInputBox: async () => bookmarkName,
    });
    await vscode.commands.executeCommand("badjuju.bookmark.prompt");
    await waitForJj(
      ctx.repoPath,
      ["bookmark", "list"],
      (out) => out.includes(bookmarkName),
      `bookmark '${bookmarkName}' exists`,
    );
  });

  test("badjuju.bookmark.prompt cancellation at QuickPick: no mutation occurs", async () => {
    stub({ showQuickPick: async () => undefined });
    const atArgs = ["log", "-r@", "--no-graph", "-T", "change_id.short()"];
    const changeIdBefore = jj(ctx.repoPath, atArgs);
    await vscode.commands.executeCommand("badjuju.bookmark.prompt");
    await quietPeriod(500, "a mutation after a cancelled QuickPick");
    assert.strictEqual(
      jj(ctx.repoPath, atArgs),
      changeIdBefore,
      "Cancelling at QuickPick must not mutate the repo",
    );
  });

  test("badjuju.bookmark.prompt delete: does not require a revision arg", async () => {
    // delete sub-action should send revision = '' to the server.
    const bookmarkName = `e2e-del-${Date.now()}`;
    jj(ctx.repoPath, ["bookmark", "create", bookmarkName, "-r@"]);

    stub({
      showQuickPick: async () => ({ label: "delete" }),
      showInputBox: async () => bookmarkName,
    });
    await vscode.commands.executeCommand("badjuju.bookmark.prompt");
    await waitForJj(
      ctx.repoPath,
      ["bookmark", "list"],
      (out) => !out.includes(bookmarkName),
      `bookmark '${bookmarkName}' is deleted`,
    );
  });

  // --- config propagation ---

  test("keymapProfile default is not 'none', so keymapsActive is true", () => {
    const config = vscode.workspace.getConfiguration("badjuju");
    const profile = config.get<string>("keymapProfile") ?? "magit";
    assert.notStrictEqual(
      profile,
      "none",
      `keymapProfile is '${profile}'; expected any active profile (not 'none')`,
    );
  });
});
