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
