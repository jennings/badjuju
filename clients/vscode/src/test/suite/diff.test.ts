import * as assert from "node:assert";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  useIsolatedRepo,
  waitForActiveEditor,
  waitForDocText,
  waitForVisibleEditor,
} from "../fixtures";

suite("E2E: virtual diff URI scheme", () => {
  const ctx = useIsolatedRepo();

  suiteSetup(() => {
    // Create a file in the working copy so the diff is non-empty and the
    // server has something concrete to resolve to a change-id.
    writeFileSync(join(ctx.repoPath, "hello.txt"), "hello world\n");
  });

  setup(async () => {
    await vscode.commands.executeCommand("badjuju.status.open");
    await waitForActiveEditor(
      (u) => u.path.endsWith("/status.jujutsu"),
      "status",
    );
  });

  // Diffs open in ViewColumn.Beside, so focus may stay on status: look at
  // all visible editors, not just the active one.
  const openChangeDiff = async () => {
    await vscode.commands.executeCommand("badjuju.diff.cursor");
    return (
      await waitForVisibleEditor(
        (u) => u.scheme === "badjuju-diff" && u.path.startsWith("/change/"),
        "badjuju-diff:///change/<id>",
      )
    ).document;
  };
  const openCommitDiff = async () => {
    await vscode.commands.executeCommand("badjuju.diff.cursor.commit");
    return (
      await waitForVisibleEditor(
        (u) => u.scheme === "badjuju-diff" && u.path.startsWith("/commit/"),
        "badjuju-diff:///commit/<id>",
      )
    ).document;
  };

  test("badjuju.diff.cursor opens a badjuju-diff:///change/<id> URI", async () => {
    await openChangeDiff();
  });

  test("change-mode diff content includes CHANGE_ID header", async () => {
    const doc = await openChangeDiff();
    await waitForDocText(
      doc.uri,
      (t) => t.startsWith("CHANGE_ID:"),
      "CHANGE_ID: header",
    );
  });

  test("change-mode diff document language is jujutsu", async () => {
    const doc = await openChangeDiff();
    assert.strictEqual(doc.languageId, "jujutsu");
  });

  test("badjuju.diff.cursor.commit opens a badjuju-diff:///commit/<id> URI", async () => {
    await openCommitDiff();
  });

  test("commit-mode diff content includes COMMIT_ID header", async () => {
    const doc = await openCommitDiff();
    await waitForDocText(
      doc.uri,
      (t) => t.startsWith("COMMIT_ID:"),
      "COMMIT_ID: header",
    );
  });

  test("no diff-change-*.jujutsu files written to disk (virtualDiffs is true)", async () => {
    await openChangeDiff();
    await openCommitDiff();
    const diskDiffs = readdirSync(join(ctx.repoPath, ".jj", "badjuju")).filter(
      (f) => f.startsWith("diff-change-") || f.startsWith("diff-commit-"),
    );
    assert.deepStrictEqual(
      diskDiffs,
      [],
      `Unexpected disk diff files (virtualDiffs should prevent these): ${diskDiffs}`,
    );
  });
});
