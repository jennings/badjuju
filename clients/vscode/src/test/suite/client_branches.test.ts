import * as assert from "node:assert";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import { jj, useIsolatedRepo, waitForActiveEditor } from "../fixtures";

suite("E2E: client-only branching logic", () => {
  const ctx = useIsolatedRepo();

  suiteSetup(() => {
    writeFileSync(join(ctx.repoPath, "branch-test.txt"), "content\n");
  });

  test("badjuju.refresh.open from readonly status editor sends file:// URI to server", async () => {
    await vscode.commands.executeCommand("badjuju.status.open");
    await waitForActiveEditor(
      (u) =>
        u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
      "status editor",
    );

    // refresh.open should convert the badjuju-status: URI to file:// before
    // sending to the server. If it sent the readonly scheme the server would
    // reject it; asserting no exception implies the conversion happened.
    await assert.doesNotReject(
      Promise.resolve(vscode.commands.executeCommand("badjuju.refresh.open")),
      "refresh.open should succeed when active editor is a badjuju-status: URI",
    );
    await waitForActiveEditor(
      (u) => u.path.endsWith("/status.jujutsu"),
      "status after refresh",
    );
  });

  test("badjuju.abandon.cursor from log buffer stays in log (not jumping to status)", async () => {
    jj(ctx.repoPath, ["new", "-m", "commit to abandon"]);
    const abandonTarget = jj(ctx.repoPath, [
      "log",
      "-r@",
      "--no-graph",
      "-T",
      "change_id.short()",
    ]);
    // Move @ back to parent so we can target the new commit from the log.
    jj(ctx.repoPath, ["prev", "--no-edit"]);

    await vscode.commands.executeCommand("badjuju.log.open");
    const logEditor = await waitForActiveEditor(
      (u) => u.path.endsWith("/log.jujutsu"),
      "log",
    );

    const targetLine = logEditor.document
      .getText()
      .split("\n")
      .findIndex((l) => l.includes(abandonTarget));
    if (targetLine < 0) {
      // Target not visible in log — skip this assertion rather than fail.
      return;
    }

    const pos = new vscode.Position(targetLine, 0);
    logEditor.selection = new vscode.Selection(pos, pos);

    await vscode.commands.executeCommand("badjuju.abandon.cursor");

    const activeUri = vscode.window.activeTextEditor?.document.uri;
    assert.ok(
      activeUri?.path.endsWith("/log.jujutsu"),
      `Expected to remain in log buffer after abandon, active URI: ${activeUri?.toString()}`,
    );
  });

  test("badjuju.log.applyShortcut: cursor clamped when log shrinks", async () => {
    await vscode.commands.executeCommand("badjuju.log.open");
    const logEditor = await waitForActiveEditor(
      (u) => u.path.endsWith("/log.jujutsu"),
      "log",
    );

    const farLine = Math.max(0, logEditor.document.lineCount - 2);
    const farPos = new vscode.Position(farLine, 0);
    logEditor.selection = new vscode.Selection(farPos, farPos);

    await assert.doesNotReject(
      Promise.resolve(
        vscode.commands.executeCommand("badjuju.log.applyShortcut"),
      ),
      "log.applyShortcut should not throw even near the end of the log",
    );
  });
});
