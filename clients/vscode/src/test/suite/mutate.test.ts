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

  const changeIdOf = (rev: string) =>
    jj(ctx.repoPath, [
      "log",
      "-r",
      rev,
      "--no-graph",
      "-T",
      "change_id.short()",
    ]);

  /** Wait until `rev` resolves to `expected` (a change id). */
  const waitForRev = (rev: string, expected: string, what: string) =>
    waitForJj(
      ctx.repoPath,
      ["log", "-r", rev, "--no-graph", "-T", "change_id.short()"],
      (id) => id === expected,
      what,
    );

  const waitForStatusEditor = (label: string) =>
    waitForActiveEditor(
      (u) =>
        u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
      `${label}: status.jujutsu`,
    );

  test("badjuju.new.open creates a child of @ and opens status", async () => {
    const before = changeIdOf("@");

    await vscode.commands.executeCommand("badjuju.new.open");

    await waitForRev("@-", before, "new @ is a child of the old @");
    await waitForStatusEditor("new.open");
  });

  test("badjuju.undo.open reverses the last operation and opens status", async () => {
    const original = changeIdOf("@");
    jj(ctx.repoPath, ["new", "-m", "temp commit for undo test"]);

    await vscode.commands.executeCommand("badjuju.undo.open");

    await waitForRev("@", original, "undo restores the previous @");
    await waitForStatusEditor("undo.open");
  });

  test("badjuju.next.open moves the working copy onto the child", async () => {
    // A → B, with @ a new empty commit on A. `next` moves @ onto B.
    jj(ctx.repoPath, ["new", "-m", "commit A"]);
    const changeA = changeIdOf("@");
    jj(ctx.repoPath, ["new", "-m", "commit B"]);
    const changeB = changeIdOf("@");
    jj(ctx.repoPath, ["new", changeA]);

    await vscode.commands.executeCommand("badjuju.next.open");

    await waitForRev("@-", changeB, "@ moved onto B");
    await waitForStatusEditor("next.open");
  });

  test("badjuju.prev.open moves the working copy onto the grandparent", async () => {
    // A → B, with @ a new empty commit on B. `prev` moves @ onto A.
    jj(ctx.repoPath, ["new", "-m", "commit A"]);
    const changeA = changeIdOf("@");
    jj(ctx.repoPath, ["new", "-m", "commit B"]);
    jj(ctx.repoPath, ["new"]);

    await vscode.commands.executeCommand("badjuju.prev.open");

    await waitForRev("@-", changeA, "@ moved onto A");
    await waitForStatusEditor("prev.open");
  });
});
