import * as assert from "node:assert";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  quietPeriod,
  useIsolatedRepo,
  waitForActiveEditor,
  waitForDocText,
  waitForVisibleEditor,
} from "../fixtures";

suite("E2E: refresh-on-mutation", () => {
  const ctx = useIsolatedRepo();

  suiteSetup(() => {
    // Ensure there is a file in the working copy so diffs are non-empty.
    writeFileSync(join(ctx.repoPath, "refresh-test.txt"), "initial content\n");
  });

  test("open change-mode diff, then jj new — content refreshes with the snapshotted change", async () => {
    await vscode.commands.executeCommand("badjuju.status.open");
    await waitForActiveEditor(
      (u) => u.path.endsWith("/status.jujutsu"),
      "status",
    );
    await vscode.commands.executeCommand("badjuju.diff.cursor");
    const { document } = await waitForVisibleEditor(
      (u) => u.scheme === "badjuju-diff" && u.path.startsWith("/change/"),
      "change-mode diff",
    );
    await waitForDocText(
      document.uri,
      (t) => t.startsWith("CHANGE_ID:"),
      "change diff content loaded",
    );
    assert.ok(
      !document.getText().includes("added-later.txt"),
      "precondition: file not in diff yet",
    );

    // `jj new` snapshots this file into the diffed change; the server then
    // sends workspace/textDocumentContent/refresh for the open diff.
    writeFileSync(join(ctx.repoPath, "added-later.txt"), "late\n");
    await vscode.commands.executeCommand("badjuju.new.open");

    await waitForDocText(
      document.uri,
      (t) => t.includes("added-later.txt"),
      "change diff refreshed to include the new file",
    );
  });

  test("open commit-mode diff, then jj new — content does NOT change (pinned)", async () => {
    await vscode.commands.executeCommand("badjuju.status.open");
    await waitForActiveEditor(
      (u) => u.path.endsWith("/status.jujutsu"),
      "status",
    );
    await vscode.commands.executeCommand("badjuju.diff.cursor.commit");
    // Diff opens ViewColumn.Beside; use visible editors, not just active.
    const { document } = await waitForVisibleEditor(
      (u) => u.scheme === "badjuju-diff" && u.path.startsWith("/commit/"),
      "commit-mode diff",
    );
    const contentBefore = await waitForDocText(
      document.uri,
      (t) => t.startsWith("COMMIT_ID:"),
      "commit diff content loaded",
    );

    await vscode.commands.executeCommand("badjuju.new.open");
    await waitForActiveEditor(
      (u) => u.path.endsWith("/status.jujutsu"),
      "status after new",
    );
    await quietPeriod(2_000, "a refresh reaching the pinned commit diff");

    assert.strictEqual(
      (await vscode.workspace.openTextDocument(document.uri)).getText(),
      contentBefore,
      "Commit-mode diff should remain pinned after jj new",
    );
  });
});
