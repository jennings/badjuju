import * as assert from "node:assert";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  closeAllEditors,
  EXTENSION_ID,
  extensionReady,
  waitFor,
} from "../fixtures";

suite("Smoke", () => {
  let tmpFile: string;

  suiteSetup(async () => {
    tmpFile = join(tmpdir(), `badjuju-smoke-${process.pid}.jujutsu`);
    writeFileSync(tmpFile, "smoke test content\n");
    const doc = await vscode.workspace.openTextDocument(
      vscode.Uri.file(tmpFile),
    );
    await vscode.window.showTextDocument(doc);
  });

  suiteTeardown(async () => {
    await closeAllEditors();
    if (existsSync(tmpFile)) rmSync(tmpFile);
  });

  test("Extension is installed", () => {
    const ext = vscode.extensions.getExtension(EXTENSION_ID);
    assert.ok(ext, `Extension '${EXTENSION_ID}' should be installed`);
  });

  test("Extension activates on jujutsu file", async () => {
    const ext = vscode.extensions.getExtension(EXTENSION_ID);
    await waitFor(
      () => ext?.isActive,
      "extension to activate after opening a .jujutsu file",
    );
    await extensionReady();
  });

  test("Commands are registered", async () => {
    const cmds = await vscode.commands.getCommands(true);
    for (const cmd of [
      "badjuju.status.open",
      "badjuju.log.open",
      "badjuju.describe.open",
      "badjuju.diff.cursor",
      "badjuju.diff.cursor.commit",
      "badjuju.version.open",
    ]) {
      assert.ok(cmds.includes(cmd), `Command '${cmd}' should be registered`);
    }
  });
});
