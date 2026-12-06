import * as assert from "node:assert";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  jj,
  run,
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
    await run("badjuju.status.open");
    await waitForActiveEditor(
      (u) => u.path.endsWith("/status.jujutsu"),
      "status",
    );
  });

  // Diffs open in ViewColumn.Beside, so focus may stay on status: look at
  // all visible editors, not just the active one.
  const openChangeDiff = async () => {
    await run("badjuju.diff.cursor");
    return (
      await waitForVisibleEditor(
        (u) => u.scheme === "badjuju-diff" && u.path.startsWith("/change/"),
        "badjuju-diff:///change/<id>",
      )
    ).document;
  };
  const openCommitDiff = async () => {
    await run("badjuju.diff.cursor.commit");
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

  // Exercises the real grammar registry: the jujutsu grammar's DIFF: region
  // includes `source.diff` from VS Code's built-in diff extension, which only
  // resolves inside a running VS Code. captureSyntaxTokens reads the file
  // from disk and picks the grammar by extension, so the server's diff text
  // is copied to a temp `.jujutsu` file (outside the repo, to keep it out of
  // jj status).
  test("diff body lines get the built-in diff grammar's scopes", async () => {
    const doc = await openChangeDiff();
    const text = await waitForDocText(
      doc.uri,
      (t) => t.includes("\n+hello world"),
      "+hello world line",
    );
    const file = join(
      mkdtempSync(join(tmpdir(), "badjuju-grammar-")),
      "diff.jujutsu",
    );
    writeFileSync(file, text);
    const tokens = await vscode.commands.executeCommand<
      { c: string; t: string }[]
    >("_workbench.captureSyntaxTokens", vscode.Uri.file(file));
    // A line may be split into several tokens (e.g. `+` punctuation, then
    // the text), so match tokens that start the line or begin with `prefix`.
    const scopesOf = (prefix: string) =>
      tokens
        .filter(
          (tok) =>
            tok.c.length > 0 &&
            (tok.c.startsWith(prefix) || prefix.startsWith(tok.c)),
        )
        .map((tok) => tok.t)
        .join(" | ");
    for (const [prefix, scope] of [
      ["+hello world", "markup.inserted.diff"],
      ["@@", "meta.diff.range.unified"],
      ["diff --git", "meta.diff.header.git"],
    ]) {
      assert.ok(
        scopesOf(prefix).includes(scope),
        `expected ${scope} on ${JSON.stringify(prefix)}; got ${JSON.stringify(scopesOf(prefix))}`,
      );
    }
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

  test("diff buffer shows the description and badjuju.describe.open describes the diff's revision, not @", async () => {
    const message = `Diff describe ${Date.now()}`;
    jj(ctx.repoPath, ["describe", "-m", message]);

    const doc = await openChangeDiff();
    const text = await waitForDocText(
      doc.uri,
      (t) => t.includes(message),
      "DESCRIPTION section with the commit description",
    );
    const descIdx = text.indexOf("DESCRIPTION:");
    assert.ok(
      descIdx >= 0 && descIdx < text.indexOf("DIFF:"),
      `DESCRIPTION: must come before DIFF:\n${text}`,
    );
    assert.ok(
      text.includes(`    ${message}`),
      `description must be indented 4 spaces:\n${text}`,
    );
    const changeId = /^CHANGE_ID: (\S+)/.exec(text)?.[1];
    assert.ok(changeId, `no CHANGE_ID header:\n${text}`);

    // Move @ off the diffed change: a describe that ignored the diff buffer
    // would now target the new, empty @ instead.
    jj(ctx.repoPath, ["new"]);

    await vscode.window.showTextDocument(doc, {
      viewColumn: vscode.ViewColumn.Beside,
      preview: false,
    });
    await waitForActiveEditor(
      (u) => u.toString() === doc.uri.toString(),
      "the diff editor",
    );
    await run("badjuju.describe.open");
    const describe = await waitForActiveEditor(
      (u) => u.path.endsWith("/describe.jujutsu"),
      "describe.jujutsu",
    );
    // describe.jujutsu may still be loaded from an earlier suite; wait for
    // VS Code to pick up the server's rewrite before asserting on it.
    const describeText = await waitForDocText(
      describe.document.uri,
      (t) => t.includes(`JJ: revision: ${changeId}`),
      `describe.jujutsu targeting ${changeId}`,
    );
    assert.ok(
      describeText.startsWith(message),
      `describe buffer must hold the diffed commit's description:\n${describeText}`,
    );
  });
});
