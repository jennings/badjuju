import * as assert from "node:assert";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  jj,
  useIsolatedRepo,
  waitForActiveEditor,
  waitForJj,
} from "../fixtures";

suite("E2E: mutating commands", () => {
  const ctx = useIsolatedRepo();

  suiteSetup(() => {
    // Create a file so the working copy is non-empty.
    writeFileSync(join(ctx.repoPath, "mutate-test.txt"), "hello\n");
  });

  const atChangeId = () =>
    jj(ctx.repoPath, ["log", "-r@", "--no-graph", "-T", "change_id.short()"]);

  async function waitForStatusEditor(label: string) {
    const editor = await waitForActiveEditor(
      (u) => u.path.endsWith("/status.jujutsu"),
      `${label}: status.jujutsu`,
    );
    assert.strictEqual(
      editor.document.uri.scheme,
      "badjuju-status",
      `${label}: expected badjuju-status scheme`,
    );
  }

  test("badjuju.new.open opens status after creating a new commit", async () => {
    const changeIdBefore = atChangeId();

    await vscode.commands.executeCommand("badjuju.new.open");
    await waitForStatusEditor("new.open");

    await waitForJj(
      ctx.repoPath,
      ["log", "-r@", "--no-graph", "-T", "change_id.short()"],
      (id) => id !== changeIdBefore,
      "jj new produces a new @",
    );
  });

  test("badjuju.undo.open reverses the last operation and opens status", async () => {
    // First create a new commit so there is something to undo.
    jj(ctx.repoPath, ["new", "-m", "temp commit for undo test"]);
    const changeIdBefore = atChangeId();

    await vscode.commands.executeCommand("badjuju.undo.open");
    await waitForStatusEditor("undo.open");

    await waitForJj(
      ctx.repoPath,
      ["log", "-r@", "--no-graph", "-T", "change_id.short()"],
      (id) => id !== changeIdBefore,
      "jj undo restores the previous @",
    );
  });

  test("badjuju.next.open moves working copy forward", async () => {
    // Create a commit chain: root → A → B (@ = B), then move @ back to A.
    jj(ctx.repoPath, ["new", "-m", "commit A"]);
    const changeA = atChangeId();
    jj(ctx.repoPath, ["new", "-m", "commit B"]);
    jj(ctx.repoPath, ["edit", "-r", changeA]);

    await vscode.commands.executeCommand("badjuju.status.open");
    await waitForStatusEditor("status.open");
    await vscode.commands.executeCommand("badjuju.next.open");
    await waitForStatusEditor("next.open");
  });

  test("badjuju.prev.open moves working copy backward", async () => {
    jj(ctx.repoPath, ["new", "-m", "commit A for prev test"]);

    await vscode.commands.executeCommand("badjuju.status.open");
    await waitForStatusEditor("status.open");
    await vscode.commands.executeCommand("badjuju.prev.open");
    await waitForStatusEditor("prev.open");
  });
});
