import * as assert from "node:assert";
import { readFileSync } from "node:fs";
import * as vscode from "vscode";
import {
  jj,
  useIsolatedRepo,
  waitForActiveEditor,
  waitForDocText,
  waitForJj,
} from "../fixtures";

suite("E2E: describe save flow", () => {
  const ctx = useIsolatedRepo();

  /** Open describe.jujutsu for @ and replace its message body with `message`. */
  async function editAndSaveDescribe(message: string): Promise<void> {
    await vscode.commands.executeCommand("badjuju.describe.open");
    const { document: doc } = await waitForActiveEditor(
      (u) => u.path.endsWith("/describe.jujutsu"),
      "describe.jujutsu",
    );
    // The buffer must show what the server just wrote for this commit, not
    // a stale copy from an earlier describe session.
    const onDisk = readFileSync(doc.uri.fsPath, "utf-8");
    await waitForDocText(
      doc.uri,
      (t) => t === onDisk,
      "describe buffer matches the file on disk",
    );
    // Replace only the description body (before the first "JJ:" line).
    const separatorLine = doc
      .getText()
      .split("\n")
      .findIndex((l) => l.startsWith("JJ:"));
    const endPos =
      separatorLine >= 0
        ? new vscode.Position(separatorLine, 0)
        : new vscode.Position(doc.lineCount, 0);
    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      doc.uri,
      new vscode.Range(new vscode.Position(0, 0), endPos),
      `${message}\n`,
    );
    assert.ok(
      await vscode.workspace.applyEdit(edit),
      "describe edit was applied",
    );
    await doc.save();
  }

  test("badjuju.describe.open opens a file:// URI", async () => {
    await vscode.commands.executeCommand("badjuju.describe.open");
    const editor = await waitForActiveEditor(
      (u) => u.path.endsWith("/describe.jujutsu"),
      "describe.jujutsu",
    );
    assert.strictEqual(
      editor.document.uri.scheme,
      "file",
      "describe.jujutsu must open as file:// so it is editable",
    );
  });

  test("editing and saving describe.jujutsu updates the commit description", async () => {
    const message = `Test description ${Date.now()}`;
    await editAndSaveDescribe(message);
    await waitForJj(
      ctx.repoPath,
      ["log", "-r@", "--no-graph", "-T", "description"],
      (desc) => desc.includes(message),
      "server ran jj describe on save",
    );
  });

  test("saving describe.jujutsu refreshes an already-open status buffer", async () => {
    await vscode.commands.executeCommand("badjuju.status.open");
    const { document: status } = await waitForActiveEditor(
      (u) =>
        u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
      "status.jujutsu",
    );
    const message = `Describe refresh test ${Date.now()}`;
    assert.ok(
      !status.getText().includes(message),
      "precondition: status lacks the new message",
    );

    await editAndSaveDescribe(message);

    // No status.open here: the open buffer must update by itself.
    await waitForDocText(
      status.uri,
      (t) => t.includes(message),
      "status shows the saved description",
    );
  });

  test("an external jj change refreshes an already-open status buffer", async () => {
    await vscode.commands.executeCommand("badjuju.status.open");
    const { document: status } = await waitForActiveEditor(
      (u) =>
        u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
      "status.jujutsu",
    );
    const message = `External describe ${Date.now()}`;

    jj(ctx.repoPath, ["describe", "-m", message]);

    // The server rewrites status.jujutsu on disk; the extension's file
    // watcher must push that into the open badjuju-status: buffer.
    await waitForDocText(
      status.uri,
      (t) => t.includes(message),
      "status shows the external change",
    );
  });
});
