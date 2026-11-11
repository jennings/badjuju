import * as assert from "node:assert";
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
    const uniqueDesc = `Test description ${Date.now()}`;

    await vscode.commands.executeCommand("badjuju.describe.open");
    const { document: doc } = await waitForActiveEditor(
      (u) => u.path.endsWith("/describe.jujutsu"),
      "describe.jujutsu",
    );

    // Replace only the description body (before the "JJ: editing this…" line).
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
      `${uniqueDesc}\n`,
    );
    await vscode.workspace.applyEdit(edit);
    await doc.save();

    await waitForJj(
      ctx.repoPath,
      ["log", "-r@", "--no-graph", "-T", "description"],
      (desc) => desc.includes(uniqueDesc),
      "server ran jj describe on save",
    );
  });

  test("saving describe.jujutsu triggers status buffer refresh", async () => {
    const marker = `Describe refresh test ${Date.now()}`;
    jj(ctx.repoPath, ["describe", "-r@", "-m", marker]);

    await vscode.commands.executeCommand("badjuju.status.open");
    const { document } = await waitForActiveEditor(
      (u) =>
        u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
      "status.jujutsu",
    );
    await waitForDocText(
      document.uri,
      (t) => t.includes(marker),
      "status shows the commit description",
    );
  });
});
