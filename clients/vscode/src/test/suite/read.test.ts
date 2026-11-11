import * as assert from "node:assert";
import * as vscode from "vscode";
import {
  useIsolatedRepo,
  waitForActiveEditor,
  waitForDocText,
} from "../fixtures";

suite("E2E: read commands", () => {
  useIsolatedRepo();

  test("badjuju.status.open opens a badjuju-status: URI ending in /status.jujutsu", async () => {
    await vscode.commands.executeCommand("badjuju.status.open");
    await waitForActiveEditor(
      (u) =>
        u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
      "status.jujutsu with badjuju-status scheme",
    );
  });

  test("badjuju.log.open opens a badjuju-status: URI ending in /log.jujutsu", async () => {
    await vscode.commands.executeCommand("badjuju.log.open");
    const editor = await waitForActiveEditor(
      (u) => u.scheme === "badjuju-status" && u.path.endsWith("/log.jujutsu"),
      "log.jujutsu with badjuju-status scheme",
    );
    await waitForDocText(
      editor.document.uri,
      (t) => t.startsWith("REVSET:"),
      "log starts with REVSET: header",
    );
  });

  test("badjuju.describe.open opens a file: URI (editable, not readonly)", async () => {
    // Ensure a status editor (not log) is active so cursor args resolve to @.
    await vscode.commands.executeCommand("badjuju.status.open");
    await waitForActiveEditor(
      (u) => u.path.endsWith("/status.jujutsu"),
      "status",
    );

    await vscode.commands.executeCommand("badjuju.describe.open");
    const editor = await waitForActiveEditor(
      (u) => u.path.endsWith("/describe.jujutsu"),
      "describe.jujutsu",
    );
    assert.strictEqual(
      editor.document.uri.scheme,
      "file",
      "describe.jujutsu should open as a file:// URI",
    );
  });
});
