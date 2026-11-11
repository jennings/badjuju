/**
 * The squash workflow: squash/unsquash a file from the status buffer, and the
 * two-step squash window (pick source, pick destination, then move changes
 * with toggle / select all / select none / edit hunk, or cancel).
 */
import * as assert from "node:assert";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  jj,
  placeCursorOn,
  quietPeriod,
  run,
  useIsolatedRepo,
  useWindowStubs,
  waitFor,
  waitForActiveEditor,
  waitForDocText,
  waitForJj,
} from "../fixtures";

suite("E2E: squash workflow", () => {
  const ctx = useIsolatedRepo();
  const stub = useWindowStubs();
  let messages: string[] = [];

  setup(() => {
    messages = [];
    stub({
      showInformationMessage: async (msg: unknown) => {
        messages.push(String(msg));
        return undefined;
      },
    });
  });

  const changeIdOf = (rev: string) =>
    jj(ctx.repoPath, ["log", "-r", rev, "--no-graph", "-T", "change_id"]);
  /** Sorted file names changed by `rev`, e.g. "a.txt b.txt". */
  const filesIn = (rev: string) =>
    jj(ctx.repoPath, ["diff", "-r", rev, "--name-only"])
      .split("\n")
      .filter(Boolean)
      .sort()
      .join(" ");
  const waitForFiles = (rev: string, expected: string, what: string) =>
    waitForJj(
      ctx.repoPath,
      ["diff", "-r", rev, "--name-only"],
      (out) => out.split("\n").filter(Boolean).sort().join(" ") === expected,
      what,
    );
  const write = (name: string, content: string) =>
    writeFileSync(join(ctx.repoPath, name), content);

  /** Text of the status-buffer block that starts with `header` (up to the next blank-line-separated header). */
  const block = (text: string, header: string) => {
    const start = text.indexOf(header);
    if (start < 0) return "";
    const end = text.indexOf("\n\n", start);
    return text.slice(start, end < 0 ? undefined : end);
  };

  /** Put the cursor on the first line equal to `line` after the line starting with `section`. */
  function placeCursorInSection(
    editor: vscode.TextEditor,
    section: string,
    line: string,
  ): void {
    const lines = editor.document.getText().split("\n");
    const from = lines.findIndex((l) => l.startsWith(section));
    const index = lines.findIndex((l, i) => i > from && l === line);
    assert.ok(
      from >= 0 && index >= 0,
      `no ${JSON.stringify(line)} after ${section} in:\n${lines.join("\n")}`,
    );
    const pos = new vscode.Position(index, 0);
    editor.selection = new vscode.Selection(pos, pos);
  }

  async function openStatus(): Promise<vscode.TextEditor> {
    await run("badjuju.status.open");
    return waitForActiveEditor(
      (u) => u.path.endsWith("/status.jujutsu"),
      "status buffer",
    );
  }

  test("squash.file moves the working-copy file under the cursor into the parent", async () => {
    jj(ctx.repoPath, ["new", "-m", "parent P"]);
    const P = changeIdOf("@");
    jj(ctx.repoPath, ["new", "-m", "work W"]);
    write("one.txt", "one\n");
    write("two.txt", "two\n");

    const status = await openStatus();
    await waitForDocText(
      status.document.uri,
      (t) => block(t, "WORKING COPY CHANGES").includes("one.txt"),
      "status lists one.txt as a working-copy change",
    );
    placeCursorInSection(status, "WORKING COPY CHANGES", "one.txt");

    await run("badjuju.squash.file");

    await waitForFiles(P, "one.txt", "one.txt moved into P");
    assert.strictEqual(
      filesIn("@"),
      "two.txt",
      "two.txt stays in the working copy",
    );
    await waitForDocText(
      status.document.uri,
      (t) => !block(t, "WORKING COPY CHANGES").includes("one.txt"),
      "status no longer lists one.txt as a working-copy change",
    );
  });

  /** Merge @ with parents X (x.txt) and Y (y.txt) and a new f.txt that is in neither. */
  function mergeWithNewFile(): { X: string; Y: string } {
    jj(ctx.repoPath, ["new", "-m", "parent X"]);
    write("x.txt", "x\n");
    const X = changeIdOf("@");
    jj(ctx.repoPath, ["new", `${X}-`, "-m", "parent Y"]);
    write("y.txt", "y\n");
    const Y = changeIdOf("@");
    jj(ctx.repoPath, ["new", X, Y, "-m", "merge"]);
    write("f.txt", "f\n");
    return { X, Y };
  }

  test("squash.file in a merge asks which parent and squashes into the one picked", async () => {
    const { X, Y } = mergeWithNewFile();
    let offered: string[] = [];
    stub({
      showQuickPick: async (items: unknown) => {
        const list = (await items) as { label: string; id: string }[];
        offered = list.map((i) => i.label);
        return list.find((i) => i.id === Y);
      },
    });

    const status = await openStatus();
    await waitForDocText(
      status.document.uri,
      (t) => block(t, "WORKING COPY CHANGES").includes("f.txt"),
      "f.txt listed",
    );
    placeCursorInSection(status, "WORKING COPY CHANGES", "f.txt");

    await run("badjuju.squash.file");

    await waitForFiles(Y, "f.txt y.txt", "f.txt squashed into Y");
    assert.deepStrictEqual(
      offered.map((l) => l.slice(0, 8)).sort(),
      [X.slice(0, 8), Y.slice(0, 8)].sort(),
      `picker offers both parents, got ${JSON.stringify(offered)}`,
    );
    assert.ok(
      offered.some((l) => l.includes("parent Y")),
      "picker labels show descriptions",
    );
    assert.strictEqual(filesIn(X), "x.txt", "X is untouched");
  });

  test("squash.file in a merge does nothing when the parent picker is cancelled", async () => {
    const { X, Y } = mergeWithNewFile();
    stub({ showQuickPick: async () => undefined });

    const status = await openStatus();
    await waitForDocText(
      status.document.uri,
      (t) => block(t, "WORKING COPY CHANGES").includes("f.txt"),
      "f.txt listed",
    );
    placeCursorInSection(status, "WORKING COPY CHANGES", "f.txt");

    await run("badjuju.squash.file");
    await quietPeriod(500, "a squash after the picker was cancelled");

    assert.strictEqual(filesIn("@"), "f.txt", "f.txt stays in the merge");
    assert.strictEqual(filesIn(X), "x.txt");
    assert.strictEqual(filesIn(Y), "y.txt");
  });

  test("unsquash.file moves the parent's file under the cursor into the working copy", async () => {
    jj(ctx.repoPath, ["new", "-m", "parent P"]);
    write("one.txt", "one\n");
    write("two.txt", "two\n");
    const P = changeIdOf("@");
    jj(ctx.repoPath, ["new", "-m", "child"]);

    const status = await openStatus();
    await waitForDocText(
      status.document.uri,
      (t) => block(t, "PARENT CHANGES").includes("one.txt"),
      "parent lists one.txt",
    );
    placeCursorInSection(status, "PARENT CHANGES", "one.txt");

    await run("badjuju.unsquash.file");

    await waitForFiles("@", "one.txt", "one.txt moved into the working copy");
    assert.strictEqual(filesIn(P), "two.txt", "two.txt stays in P");
    await waitForDocText(
      status.document.uri,
      (t) => block(t, "WORKING COPY CHANGES").includes("one.txt"),
      "status shows one.txt as a working-copy change",
    );
  });

  /**
   * D ("dest D", empty) → S ("source S", a.txt + b.txt) → @. Select S then D
   * from the status buffer and return the squash window editor.
   */
  async function openSquashWindow(): Promise<{
    S: string;
    D: string;
    window: vscode.TextEditor;
  }> {
    jj(ctx.repoPath, ["new", "-m", "dest D"]);
    const D = changeIdOf("@");
    jj(ctx.repoPath, ["new", "-m", "source S"]);
    write("a.txt", "alpha\n");
    write("b.txt", "bravo\n");
    const S = changeIdOf("@");
    jj(ctx.repoPath, ["new"]);

    const status = await openStatus();
    await waitForDocText(
      status.document.uri,
      (t) => t.includes(S.slice(0, 8)),
      "status lists S",
    );
    placeCursorOn(status, S.slice(0, 8));
    await run("badjuju.squash.commit.cursor");
    await waitFor(
      () =>
        messages.some((m) =>
          m.startsWith(`Pending squash source: ${S.slice(0, 8)}`),
        ),
      "S announced as squash source",
      { describeLast: () => JSON.stringify(messages) },
    );
    placeCursorOn(await openStatus(), D.slice(0, 8));
    await run("badjuju.squash.commit.cursor");
    const window = await waitForActiveEditor(
      // File name is "<from short id>-<into short id>.jujutsu".
      (u) => {
        const m = /\/squash\/([a-z]+)-([a-z]+)\.jujutsu$/.exec(u.path);
        return m !== null && S.startsWith(m[1]) && D.startsWith(m[2]);
      },
      "squash window for S → D",
    );
    await waitForDocText(
      window.document.uri,
      (t) => /REMAINING CHANGES:[\s\S]*a\.txt[\s\S]*b\.txt/.test(t),
      "both files start in REMAINING",
    );
    return { S, D, window };
  }

  const section = (text: string, name: "SELECTED" | "REMAINING") => {
    const start = text.indexOf(`${name} CHANGES:`);
    const end =
      name === "SELECTED" ? text.indexOf("REMAINING CHANGES:") : text.length;
    return start < 0 ? "" : text.slice(start, end);
  };

  test("squash.toggle moves the file under the cursor from source to destination", async () => {
    const { S, D, window } = await openSquashWindow();
    placeCursorInSection(window, "REMAINING CHANGES:", "a.txt");

    await run("badjuju.squash.toggle.cursor");

    await waitForFiles(D, "a.txt", "a.txt squashed into D");
    assert.strictEqual(filesIn(S), "b.txt", "b.txt stays in S");
    await waitForDocText(
      window.document.uri,
      (t) =>
        section(t, "SELECTED").includes("a.txt") &&
        !section(t, "REMAINING").includes("a.txt"),
      "window shows a.txt as selected",
    );
  });

  test("squash.select_all moves everything to the destination and select_none moves it back", async () => {
    const { S, D, window } = await openSquashWindow();

    await run("badjuju.squash.select_all.run");
    await waitForFiles(D, "a.txt b.txt", "all files squashed into D");
    assert.strictEqual(filesIn(S), "", "S is emptied");
    await waitForDocText(
      window.document.uri,
      (t) =>
        section(t, "SELECTED").includes("b.txt") &&
        !section(t, "REMAINING").includes(".txt"),
      "window shows everything selected",
    );

    await run("badjuju.squash.select_none.run");
    await waitForFiles(S, "a.txt b.txt", "all files back in S");
    assert.strictEqual(filesIn(D), "", "D is empty again");
    await waitForDocText(
      window.document.uri,
      (t) =>
        !section(t, "SELECTED").includes(".txt") &&
        section(t, "REMAINING").includes("b.txt"),
      "window shows nothing selected",
    );
  });

  test("squash.edit_hunk opens the hunk under the cursor for editing", async () => {
    const { S, D, window } = await openSquashWindow();
    placeCursorInSection(window, "REMAINING CHANGES:", "a.txt");
    const hunkLine = window.selection.active.line + 1;
    const pos = new vscode.Position(hunkLine, 0);
    window.selection = new vscode.Selection(pos, pos);
    assert.ok(
      window.document.lineAt(hunkLine).text.startsWith("@@"),
      "cursor is on a.txt's hunk header",
    );

    await run("badjuju.squash.edit_hunk.cursor");

    const edit = await waitForActiveEditor(
      (u) => u.path.endsWith("/hunk-edit.jujutsu"),
      "hunk edit buffer",
    );
    const text = await waitForDocText(
      edit.document.uri,
      (t) => t.includes("+alpha"),
      "hunk body shown",
    );
    assert.ok(
      text.includes(`JJ: from: ${S}`) && text.includes(`JJ: into: ${D}`),
      `metadata names S and D:\n${text}`,
    );
    assert.ok(text.includes("JJ: file: a.txt"), "metadata names the file");
  });

  test("cancel.run drops a pending squash source", async () => {
    jj(ctx.repoPath, ["new", "-m", "first"]);
    const first = changeIdOf("@");
    jj(ctx.repoPath, ["new", "-m", "second"]);
    const second = changeIdOf("@");

    const status = await openStatus();
    await waitForDocText(
      status.document.uri,
      (t) => t.includes(first.slice(0, 8)),
      "status lists first",
    );
    placeCursorOn(status, first.slice(0, 8));
    await run("badjuju.squash.commit.cursor");
    await waitFor(
      () =>
        messages.some((m) =>
          m.startsWith(`Pending squash source: ${first.slice(0, 8)}`),
        ),
      "first is the source",
    );

    await run("badjuju.cancel.run");
    await waitFor(
      () => messages.includes("Operation cancelled."),
      "cancellation announced",
      {
        describeLast: () => JSON.stringify(messages),
      },
    );
    assert.deepStrictEqual(
      messages.filter((m) => m.startsWith("cancel:")),
      [],
      "cancel.run must not report an error",
    );

    // With the source dropped, `s` on another commit starts a new selection
    // instead of opening a squash window.
    placeCursorOn(await openStatus(), second.slice(0, 8));
    await run("badjuju.squash.commit.cursor");
    await waitFor(
      () =>
        messages.some((m) =>
          m.startsWith(`Pending squash source: ${second.slice(0, 8)}`),
        ),
      "second becomes the new source",
      { describeLast: () => JSON.stringify(messages) },
    );
  });

  test("squash.toggle outside a change section reports the server's error", async () => {
    const { window } = await openSquashWindow();
    const pos = new vscode.Position(0, 0); // "SQUASHING:" header
    window.selection = new vscode.Selection(pos, pos);

    await run("badjuju.squash.toggle.cursor");

    await waitFor(
      () =>
        messages.find(
          (m) =>
            m.startsWith("squash.toggle:") &&
            m.includes("not in a SELECTED or REMAINING section"),
        ),
      "error message for a toggle outside any section",
      { describeLast: () => JSON.stringify(messages) },
    );
  });
});
