import * as assert from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type * as vscode from "vscode";
import {
  jj,
  quietPeriod,
  run,
  useIsolatedRepo,
  waitForActiveEditor,
  waitForDocText,
} from "../fixtures";

/** Run git (no network: every remote here is a local path) and return stdout. */
function git(args: string[], cwd?: string): string {
  const result = spawnSync(
    "git",
    [
      "-c",
      "user.name=Other User",
      "-c",
      "user.email=other@example.com",
      ...args,
    ],
    { cwd, encoding: "utf-8" },
  );
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed:\n${result.stderr}`);
  }
  return result.stdout.trim();
}

suite("E2E: fetch and push", () => {
  // Registered first so its teardown (op restore) runs before ours.
  const ctx = useIsolatedRepo();

  let scratch = "";
  let bare = "";

  /** Ref `feature` as the bare remote sees it, or "" if absent. */
  const remoteFeature = (): string => {
    const result = spawnSync(
      "git",
      [
        "--git-dir",
        bare,
        "rev-parse",
        "--verify",
        "--quiet",
        "refs/heads/feature",
      ],
      { encoding: "utf-8" },
    );
    return result.status === 0 ? result.stdout.trim() : "";
  };

  const localCommitId = (rev: string) =>
    jj(ctx.repoPath, ["log", "-r", rev, "--no-graph", "-T", "commit_id"]);

  setup(() => {
    scratch = mkdtempSync(join(tmpdir(), "badjuju-e2e-remote-"));
    bare = join(scratch, "remote.git");
    git(["init", "--bare", "--quiet", bare]);
    jj(ctx.repoPath, ["git", "remote", "add", "origin", bare]);
  });

  // `jj op restore` (useIsolatedRepo's teardown, which ran first) does not
  // undo git remote config, so drop the remote and its directory here.
  teardown(() => {
    jj(ctx.repoPath, ["git", "remote", "remove", "origin"]);
    rmSync(scratch, { recursive: true, force: true });
  });

  /**
   * A described commit on its own branch off root, bookmarked `feature` and
   * tracked against origin, with an empty working copy on top. Branching off
   * root keeps undescribed commits out of the push.
   */
  const createPushableFeature = () => {
    jj(ctx.repoPath, ["new", "root()", "-m", "feature work"]);
    jj(ctx.repoPath, ["bookmark", "create", "feature", "-r", "@"]);
    jj(ctx.repoPath, ["bookmark", "track", "feature@origin"]);
    jj(ctx.repoPath, ["new"]);
  };

  /** Push `feature` with the jj CLI, as arrangement for the tests. */
  const pushFeatureWithCli = (): string => {
    jj(ctx.repoPath, ["git", "push"]);
    const id = remoteFeature();
    assert.ok(id, "precondition: feature exists on the remote");
    return id;
  };

  /** Add a commit on top of the remote's `feature` straight from git. */
  const addCommitToRemoteFeature = (message: string): string => {
    const clone = join(scratch, "other-clone");
    git(["clone", "--quiet", bare, clone]);
    git(["checkout", "--quiet", "-b", "feature", "origin/feature"], clone);
    git(["commit", "--quiet", "--allow-empty", "-m", message], clone);
    git(["push", "--quiet", "origin", "feature"], clone);
    return remoteFeature();
  };

  const waitForStatus = async (): Promise<vscode.Uri> =>
    (
      await waitForActiveEditor(
        (u) =>
          u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
        "status.jujutsu",
      )
    ).document.uri;

  /**
   * The server refreshes an open status buffer whenever a debounced (500ms)
   * watcher sees an operation it didn't cause. The arrangement above ran jj
   * from outside, so that refresh is still pending; if it landed after the
   * command wrote its `MESSAGE:` prelude it would replace the message with a
   * plain status. Let it fire (with no status buffer open it is a no-op)
   * before running a command whose message the test asserts on. This is a
   * product bug (#110); remove this wait when it is fixed.
   */
  const settleOpHeadWatcher = () =>
    quietPeriod(800, "pending debounced op-head watcher refresh");

  test("badjuju.push.normal pushes the tracked bookmark and opens status", async () => {
    createPushableFeature();
    const commit = localCommitId("feature");
    assert.strictEqual(remoteFeature(), "", "precondition: nothing pushed yet");

    await run("badjuju.push.normal");

    assert.strictEqual(remoteFeature(), commit);
    const uri = await waitForStatus();
    // `feature*` marks a bookmark that differs from origin; once pushed it
    // renders as plain `feature`.
    const text = await waitForDocText(
      uri,
      (t) => /feature work/.test(t) && !t.includes("feature*"),
      "status shows the pushed bookmark as in sync with origin",
    );
    assert.match(text, /feature work.*\bfeature\b/);
  });

  test("badjuju.push.forceWithLease moves the remote ref after the pushed commit is rewritten", async () => {
    createPushableFeature();
    const pushed = pushFeatureWithCli();
    jj(ctx.repoPath, [
      "describe",
      "-r",
      "feature",
      "-m",
      "feature work, reworded",
    ]);
    const rewritten = localCommitId("feature");
    assert.notStrictEqual(
      rewritten,
      pushed,
      "precondition: commit was rewritten",
    );

    await run("badjuju.push.forceWithLease");

    assert.strictEqual(remoteFeature(), rewritten);
    const uri = await waitForStatus();
    await waitForDocText(
      uri,
      (t) => t.includes("feature work, reworded") && !t.includes("feature*"),
      "status shows the rewritten bookmark as in sync with origin",
    );
  });

  // The issue expected a plain push of a rewrite to be rejected. It is not:
  // `jj git push` already pushes a rewrite of a commit the remote still has
  // as last fetched (it only refuses when the remote moved), and the server
  // ignores `forceWithLease`. This pins down what push.normal really does.
  test("badjuju.push.normal also pushes a rewrite of an already-pushed commit", async () => {
    createPushableFeature();
    const pushed = pushFeatureWithCli();
    jj(ctx.repoPath, [
      "describe",
      "-r",
      "feature",
      "-m",
      "feature work, reworded",
    ]);
    const rewritten = localCommitId("feature");
    assert.notStrictEqual(
      rewritten,
      pushed,
      "precondition: commit was rewritten",
    );

    await run("badjuju.push.normal");

    assert.strictEqual(remoteFeature(), rewritten);
    await waitForStatus();
  });

  for (const command of [
    "badjuju.push.normal",
    "badjuju.push.forceWithLease",
  ]) {
    test(`${command} is rejected and reported when the remote moved since the last fetch`, async () => {
      createPushableFeature();
      pushFeatureWithCli();
      const theirs = addCommitToRemoteFeature("their work");
      jj(ctx.repoPath, [
        "describe",
        "-r",
        "feature",
        "-m",
        "feature work, reworded",
      ]);

      await settleOpHeadWatcher();
      await run(command);

      assert.strictEqual(
        remoteFeature(),
        theirs,
        "the remote ref must keep the other user's commit",
      );
      const uri = await waitForStatus();
      const text = await waitForDocText(
        uri,
        (t) => t.startsWith("MESSAGE: push failed"),
        "status opens with a push failed message",
      );
      assert.match(text, /stale info/);
    });
  }

  test("badjuju.fetch.run brings in a commit added to the remote and refreshes status", async () => {
    createPushableFeature();
    const pushed = pushFeatureWithCli();
    const theirs = addCommitToRemoteFeature("their work");
    assert.notStrictEqual(theirs, pushed, "precondition: remote moved ahead");
    assert.strictEqual(
      jj(ctx.repoPath, [
        "log",
        "-r",
        `description(substring:"their work")`,
        "--no-graph",
        "-T",
        "commit_id",
      ]),
      "",
      "precondition: their commit is unknown locally",
    );

    await run("badjuju.fetch.run");

    const tracked = jj(ctx.repoPath, [
      "log",
      "-r",
      "remote_bookmarks(feature, origin)",
      "--no-graph",
      "-T",
      "commit_id",
    ]);
    assert.strictEqual(tracked, theirs);
    const uri = await waitForStatus();
    await waitForDocText(
      uri,
      (t) => t.includes("their work"),
      "status shows the fetched commit",
    );
  });

  test("badjuju.fetch.run reports the failure when the remote is unreachable", async () => {
    jj(ctx.repoPath, [
      "git",
      "remote",
      "set-url",
      "origin",
      join(scratch, "does-not-exist.git"),
    ]);

    await settleOpHeadWatcher();
    await run("badjuju.fetch.run");

    const uri = await waitForStatus();
    await waitForDocText(
      uri,
      (t) => t.startsWith("MESSAGE: fetch failed"),
      "status opens with a fetch failed message",
    );
  });

  for (const command of [
    "badjuju.push.normal",
    "badjuju.push.forceWithLease",
  ]) {
    test(`${command} reports the failure when the remote is unreachable`, async () => {
      createPushableFeature();
      jj(ctx.repoPath, [
        "git",
        "remote",
        "set-url",
        "origin",
        join(scratch, "does-not-exist.git"),
      ]);

      await settleOpHeadWatcher();
      await run(command);

      const uri = await waitForStatus();
      await waitForDocText(
        uri,
        (t) => t.startsWith("MESSAGE: push failed"),
        "status opens with a push failed message",
      );
    });
  }
});
