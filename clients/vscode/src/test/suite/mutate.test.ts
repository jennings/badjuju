import * as assert from "node:assert";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  jj,
  run,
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

    await run("badjuju.new.open");

    await waitForRev("@-", before, "new @ is a child of the old @");
    await waitForStatusEditor("new.open");
  });

  test("badjuju.undo.open reverses the last operation and opens status", async () => {
    const original = changeIdOf("@");
    jj(ctx.repoPath, ["new", "-m", "temp commit for undo test"]);

    await run("badjuju.undo.open");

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

    await run("badjuju.next.open");

    await waitForRev("@-", changeB, "@ moved onto B");
    await waitForStatusEditor("next.open");
  });

  test("badjuju.prev.open moves the working copy onto the grandparent", async () => {
    // A → B, with @ a new empty commit on B. `prev` moves @ onto A.
    jj(ctx.repoPath, ["new", "-m", "commit A"]);
    const changeA = changeIdOf("@");
    jj(ctx.repoPath, ["new", "-m", "commit B"]);
    jj(ctx.repoPath, ["new"]);

    await run("badjuju.prev.open");

    await waitForRev("@-", changeA, "@ moved onto A");
    await waitForStatusEditor("prev.open");
  });

  const fullChangeId = (rev: string) =>
    jj(ctx.repoPath, ["log", "-r", rev, "--no-graph", "-T", "change_id"]);

  /** Full change ids of every commit in `revset`, sorted. */
  const changeIdsIn = (revset: string) =>
    jj(ctx.repoPath, [
      "log",
      "-r",
      revset,
      "--no-graph",
      "-T",
      'change_id ++ "\\n"',
    ])
      .split("\n")
      .sort();

  test("badjuju.next.edit edits the child itself instead of creating a commit on top of it", async () => {
    // A → B, with @ = A. `next --edit` makes @ B itself; `next.open` would
    // have created a new empty commit on B.
    jj(ctx.repoPath, ["new", "-m", "commit A"]);
    const changeA = fullChangeId("@");
    jj(ctx.repoPath, ["new", "-m", "commit B"]);
    const changeB = fullChangeId("@");
    jj(ctx.repoPath, ["edit", changeA]);
    assert.deepStrictEqual(changeIdsIn("@"), [changeA], "precondition: @ is A");

    await run("badjuju.next.edit");

    await waitForJj(
      ctx.repoPath,
      ["log", "-r", "@", "--no-graph", "-T", "change_id"],
      (id) => id === changeB,
      "@ is B itself",
    );
    assert.deepStrictEqual(
      changeIdsIn(`descendants(${changeA})`),
      [changeA, changeB].sort(),
      "no new commit was created on top of B",
    );
    await waitForStatusEditor("next.edit");
  });

  test("badjuju.prev.edit edits the parent itself instead of creating a commit on top of it", async () => {
    // A → B, with @ = B. `prev --edit` makes @ A itself; `prev.open` would
    // have created a new empty commit on A.
    jj(ctx.repoPath, ["new", "-m", "commit A"]);
    const changeA = fullChangeId("@");
    jj(ctx.repoPath, ["new", "-m", "commit B"]);
    const changeB = fullChangeId("@");

    await run("badjuju.prev.edit");

    await waitForJj(
      ctx.repoPath,
      ["log", "-r", "@", "--no-graph", "-T", "change_id"],
      (id) => id === changeA,
      "@ is A itself",
    );
    assert.deepStrictEqual(
      changeIdsIn(`descendants(${changeA})`),
      [changeA, changeB].sort(),
      "no new commit was created on top of A",
    );
    await waitForStatusEditor("prev.edit");
  });
});
