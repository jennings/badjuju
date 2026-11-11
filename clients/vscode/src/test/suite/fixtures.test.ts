import * as assert from "node:assert";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { jj, useIsolatedRepo } from "../fixtures";

suite("E2E fixtures canary", () => {
  const ctx = useIsolatedRepo();
  const canaryFile = "canary-isolation.txt";
  const allDescriptions = () =>
    jj(ctx.repoPath, ["log", "-r", "all()", "--no-graph", "-T", "description"]);

  test("BADJUJU_E2E_WORKSPACE points to a real .jj directory", () => {
    assert.ok(
      existsSync(join(ctx.repoPath, ".jj")),
      `.jj directory should exist at ${ctx.repoPath}`,
    );
  });

  // The next two tests run in order: the first dirties the repo, the second
  // checks that per-test teardown put it back.
  test("isolation canary: dirty the repo", () => {
    writeFileSync(join(ctx.repoPath, canaryFile), "leak\n");
    jj(ctx.repoPath, ["new", "-m", "canary commit"]);
    assert.ok(
      allDescriptions().includes("canary commit"),
      "canary commit was created",
    );
  });

  test("isolation canary: previous test's changes were restored", () => {
    assert.ok(
      !existsSync(join(ctx.repoPath, canaryFile)),
      "file written by the previous test should have been removed",
    );
    assert.ok(
      !allDescriptions().includes("canary commit"),
      "commit created by the previous test should have been undone",
    );
  });
});
