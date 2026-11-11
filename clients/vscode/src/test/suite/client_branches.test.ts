import * as assert from "node:assert";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  jj,
  useIsolatedRepo,
  waitForActiveEditor,
  waitForDocText,
  waitForJj,
} from "../fixtures";

suite("E2E: client-only branching logic", () => {
  const ctx = useIsolatedRepo();

  suiteSetup(() => {
    writeFileSync(join(ctx.repoPath, "branch-test.txt"), "content\n");
  });

  /** Put the cursor at the start of the first line containing `needle`. */
  function placeCursorOn(editor: vscode.TextEditor, needle: string): void {
    const line = editor.document
      .getText()
      .split("\n")
      .findIndex((l) => l.includes(needle));
    assert.ok(
      line >= 0,
      `no line containing ${JSON.stringify(needle)} in:\n${editor.document.getText()}`,
    );
    const pos = new vscode.Position(line, 0);
    editor.selection = new vscode.Selection(pos, pos);
  }

  test("badjuju.refresh.open from the status buffer shows the current repo state", async () => {
    await vscode.commands.executeCommand("badjuju.status.open");
    const { document } = await waitForActiveEditor(
      (u) =>
        u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
      "status editor",
    );
    const marker = `refresh marker ${Date.now()}`;
    jj(ctx.repoPath, ["describe", "-m", marker]);

    // The active editor is a badjuju-status: URI; refresh.open must send the
    // file:// form the server can resolve.
    await vscode.commands.executeCommand("badjuju.refresh.open");

    await waitForDocText(
      document.uri,
      (t) => t.includes(marker),
      "status shows new description",
    );
  });

  test("badjuju.abandon.cursor from the log abandons the commit under the cursor and stays in the log", async () => {
    jj(ctx.repoPath, ["new", "-m", "commit to abandon"]);
    const target = jj(ctx.repoPath, [
      "log",
      "-r@",
      "--no-graph",
      "-T",
      "change_id.short(8)",
    ]);
    // Leave the target as a mutable sibling of @ so the default log shows it.
    jj(ctx.repoPath, ["new", "@-"]);

    await vscode.commands.executeCommand("badjuju.log.open");
    const logEditor = await waitForActiveEditor(
      (u) => u.path.endsWith("/log.jujutsu"),
      "log",
    );
    await waitForDocText(
      logEditor.document.uri,
      (t) => t.includes(target),
      "target in log",
    );
    placeCursorOn(logEditor, target);

    await vscode.commands.executeCommand("badjuju.abandon.cursor");

    await waitForJj(
      ctx.repoPath,
      ["log", "-r", "all()", "--no-graph", "-T", 'change_id.short(8) ++ "\\n"'],
      (ids) => !ids.split("\n").includes(target),
      `commit ${target} is abandoned`,
    );
    const activeUri = vscode.window.activeTextEditor?.document.uri;
    assert.ok(
      activeUri?.path.endsWith("/log.jujutsu"),
      `Expected to remain in log buffer after abandon, active URI: ${activeUri?.toString()}`,
    );
  });

  test("badjuju.log.applyShortcut applies the JJ: shortcut under the cursor and keeps the cursor in range", async () => {
    await vscode.commands.executeCommand("badjuju.log.open");
    const logEditor = await waitForActiveEditor(
      (u) => u.path.endsWith("/log.jujutsu"),
      "log",
    );
    const text = await waitForDocText(
      logEditor.document.uri,
      (t) => /^JJ: Stack: +\S/m.test(t),
      "log lists the Stack shortcut",
    );
    const stackRevset = /^JJ: Stack: +(.+)$/m.exec(text)?.[1]?.trim() ?? "";
    assert.ok(
      !text.startsWith(`REVSET: ${stackRevset}\n`),
      "precondition: log is not already showing the Stack revset",
    );
    placeCursorOn(logEditor, "JJ: Stack:");

    await vscode.commands.executeCommand("badjuju.log.applyShortcut");

    await waitForDocText(
      logEditor.document.uri,
      (t) => t.startsWith(`REVSET: ${stackRevset}\n`),
      "REVSET header switched to the Stack shortcut",
    );
    const { line } = logEditor.selection.active;
    assert.ok(
      line < logEditor.document.lineCount,
      `cursor line ${line} is outside the ${logEditor.document.lineCount}-line document`,
    );
  });
});
