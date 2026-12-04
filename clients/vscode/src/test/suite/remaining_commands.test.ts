import * as assert from "node:assert";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  EXTENSION_ID,
  jj,
  placeCursorOn,
  run,
  useIsolatedRepo,
  useWindowStubs,
  waitFor,
  waitForActiveEditor,
  waitForDocText,
  waitForJj,
} from "../fixtures";

interface HelpEntry {
  key: string;
  action: string;
  description: string;
}

interface QuickPickCall {
  items: Array<{ label: string; description?: string }>;
  options: { title?: string } | undefined;
}

/** Contents of the repo-root `version` file: the single source of both versions. */
function projectVersion(): string {
  const ext = vscode.extensions.getExtension(EXTENSION_ID);
  assert.ok(ext, `extension ${EXTENSION_ID} is installed`);
  return readFileSync(join(ext.extensionPath, "../../version"), "utf-8").trim();
}

/** Pids of the language server processes spawned by this extension host. */
function serverPids(): number[] {
  const table = execFileSync("ps", ["-A", "-o", "pid=,ppid=,command="], {
    encoding: "utf-8",
  });
  return table
    .split("\n")
    .map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l))
    .filter(
      (m): m is RegExpExecArray =>
        m !== null &&
        Number(m[2]) === process.pid &&
        /badjuju(\.exe)?\s+lsp\b/.test(m[3]),
    )
    .map((m) => Number(m[1]));
}

suite("E2E: remaining client commands", () => {
  const ctx = useIsolatedRepo();
  const stub = useWindowStubs();

  const fullChangeId = (rev: string) =>
    jj(ctx.repoPath, ["log", "-r", rev, "--no-graph", "-T", "change_id"]);

  /** Open the log and wait until it lists `needle`. */
  const openLogShowing = async (needle: string) => {
    await run("badjuju.log.open");
    const editor = await waitForActiveEditor(
      (u) => u.path.endsWith("/log.jujutsu"),
      "log",
    );
    await waitForDocText(
      editor.document.uri,
      (t) => t.includes(needle),
      `log lists ${needle}`,
    );
    return editor;
  };

  // --- badjuju.describe.finalize ---

  test("badjuju.describe.finalize saves the describe buffer, closes it, and the description lands in jj", async () => {
    const message = `Finalized description ${Date.now()}`;
    await run("badjuju.describe.open");
    const { document: doc } = await waitForActiveEditor(
      (u) => u.path.endsWith("/describe.jujutsu"),
      "describe.jujutsu",
    );
    const onDisk = readFileSync(doc.uri.fsPath, "utf-8");
    await waitForDocText(
      doc.uri,
      (t) => t === onDisk,
      "describe buffer matches the file on disk",
    );

    // Edit but do NOT save: finalize itself must do the saving.
    const separator = doc
      .getText()
      .split("\n")
      .findIndex((l) => l.startsWith("JJ:"));
    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      doc.uri,
      new vscode.Range(
        new vscode.Position(0, 0),
        new vscode.Position(separator >= 0 ? separator : doc.lineCount, 0),
      ),
      `${message}\n`,
    );
    assert.ok(await vscode.workspace.applyEdit(edit), "apply describe edit");
    assert.ok(doc.isDirty, "precondition: the edited buffer is unsaved");
    assert.ok(
      !jj(ctx.repoPath, [
        "log",
        "-r@",
        "--no-graph",
        "-T",
        "description",
      ]).includes(message),
      "precondition: jj does not have the description yet",
    );

    await run("badjuju.describe.finalize");

    await waitForJj(
      ctx.repoPath,
      ["log", "-r@", "--no-graph", "-T", "description"],
      (desc) => desc.includes(message),
      "finalize saved the description into jj",
    );
    await waitFor(
      () =>
        !vscode.window.tabGroups.all
          .flatMap((g) => g.tabs)
          .some(
            (t) =>
              t.input instanceof vscode.TabInputText &&
              t.input.uri.path.endsWith("/describe.jujutsu"),
          ),
      "describe editor closed",
    );
  });

  // --- badjuju.ret.dispatch ---

  /**
   * Record every command id passed to `vscode.commands.executeCommand`, while
   * still running it. Needed for `editor.action.revealDefinition`: editor
   * commands act on the focused editor widget, and the test window is not
   * focused, so the command itself is a silent no-op here. What the test can
   * observe is that ret.dispatch asked for it with the cursor on the right line.
   */
  const spyOnCommands = () => {
    const issued: string[] = [];
    const original = vscode.commands.executeCommand;
    (vscode.commands as { executeCommand: unknown }).executeCommand = (
      id: string,
      ...args: unknown[]
    ) => {
      issued.push(id);
      return original.call(vscode.commands, id, ...args);
    };
    teardown(() => {
      (vscode.commands as { executeCommand: unknown }).executeCommand =
        original;
    });
    return issued;
  };

  test("badjuju.ret.dispatch on a JJ: shortcut line applies the log shortcut instead of going to a definition", async () => {
    const editor = await openLogShowing("JJ: Stack:");
    const stackRevset =
      /^JJ: Stack: +(.+)$/m.exec(editor.document.getText())?.[1]?.trim() ?? "";
    assert.ok(
      !editor.document.getText().startsWith(`REVSET: ${stackRevset}\n`),
      "precondition: log is not already showing the Stack revset",
    );
    placeCursorOn(editor, "JJ: Stack:");
    const issued = spyOnCommands();

    await run("badjuju.ret.dispatch");

    await waitForDocText(
      editor.document.uri,
      (t) => t.startsWith(`REVSET: ${stackRevset}\n`),
      "REVSET header switched to the Stack shortcut",
    );
    assert.ok(
      !issued.includes("editor.action.revealDefinition"),
      `a shortcut line must not trigger go-to-definition; issued: ${issued}`,
    );
  });

  test("badjuju.ret.dispatch on a commit line runs go-to-definition, which resolves to that commit's change diff", async () => {
    // A mutable sibling of @ so the default log lists it on its own line.
    jj(ctx.repoPath, ["new", "-m", "ret dispatch target"]);
    const target = fullChangeId("@");
    jj(ctx.repoPath, ["new", "@-"]);
    assert.notStrictEqual(fullChangeId("@"), target, "@ is not the target");

    const editor = await openLogShowing(target.slice(0, 8));
    placeCursorOn(editor, target.slice(0, 8));
    const issued = spyOnCommands();

    await run("badjuju.ret.dispatch");

    assert.ok(
      issued.includes("editor.action.revealDefinition"),
      `a commit line must trigger go-to-definition; issued: ${issued}`,
    );
    assert.ok(
      !issued.includes("badjuju.log.applyShortcut"),
      "a commit line must not apply a log shortcut",
    );
    // What go-to-definition lands on at the cursor ret.dispatch used.
    const locations = await vscode.commands.executeCommand<vscode.Location[]>(
      "vscode.executeDefinitionProvider",
      editor.document.uri,
      editor.selection.active,
    );
    assert.deepStrictEqual(
      locations.map((l) => `${l.uri.scheme}:${l.uri.path}`),
      [`badjuju-diff:/change/${target}`],
      "the definition is the change diff of the commit under the cursor",
    );
  });

  // --- RET / Ctrl-RET on file rows (Magit's visit-file / visit-worktree-file) ---

  test("RET on a file row visits the editable working-tree file at @ and a snapshot elsewhere; Ctrl-RET always visits the working-tree file", async () => {
    writeFileSync(join(ctx.repoPath, "visit-parent.txt"), "parent\n");
    jj(ctx.repoPath, ["new", "-m", "visit target"]);
    writeFileSync(join(ctx.repoPath, "visit-wc.txt"), "wc\n");

    await run("badjuju.status.open");
    const editor = await waitForActiveEditor(
      (u) =>
        u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
      "status",
    );
    await waitForDocText(
      editor.document.uri,
      (t) =>
        t.includes("\nvisit-wc.txt\n") && t.includes("\nvisit-parent.txt\n"),
      "status lists both files",
    );
    /** Run a location provider on the status row that is exactly `row`. */
    const visit = async (provider: string, row: string) => {
      const line = editor.document
        .getText()
        .split("\n")
        .findIndex((l) => l === row);
      const locations = await vscode.commands.executeCommand<vscode.Location[]>(
        provider,
        editor.document.uri,
        new vscode.Position(line, 0),
      );
      assert.strictEqual(locations.length, 1, `${provider} on ${row}`);
      return locations[0].uri;
    };

    const atWorkingCopy = await visit(
      "vscode.executeDefinitionProvider",
      "visit-wc.txt",
    );
    assert.ok(
      atWorkingCopy.scheme === "file" &&
        atWorkingCopy.path.endsWith("/visit-wc.txt") &&
        !atWorkingCopy.path.includes("/.jj/"),
      `RET at @ opens the working-tree file; got ${atWorkingCopy}`,
    );

    const atParent = await visit(
      "vscode.executeDefinitionProvider",
      "visit-parent.txt",
    );
    assert.strictEqual(
      atParent.scheme,
      "badjuju-file",
      `RET at @- opens a snapshot; got ${atParent}`,
    );

    const worktreeFromParent = await visit(
      "vscode.executeImplementationProvider",
      "visit-parent.txt",
    );
    assert.ok(
      worktreeFromParent.scheme === "file" &&
        worktreeFromParent.path.endsWith("/visit-parent.txt") &&
        !worktreeFromParent.path.includes("/.jj/"),
      `Ctrl-RET at @- opens the working-tree file; got ${worktreeFromParent}`,
    );
  });

  // --- badjuju.help.open ---

  /** Run help.open from the buffer type in `uri` and capture the QuickPick. */
  const captureHelp = async (uriPredicate: (u: vscode.Uri) => boolean) => {
    await waitForActiveEditor(uriPredicate, "help source buffer");
    const calls: QuickPickCall[] = [];
    stub({
      showQuickPick: async (items: unknown, options: unknown) => {
        calls.push({
          items: (await items) as QuickPickCall["items"],
          options: options as QuickPickCall["options"],
        });
        return undefined;
      },
    });
    await run("badjuju.help.open");
    assert.strictEqual(
      calls.length,
      1,
      "help.open shows exactly one QuickPick",
    );
    return calls[0];
  };

  test("badjuju.help.open from the status buffer lists the magit status bindings", async () => {
    await run("badjuju.status.open");
    const call = await captureHelp(
      (u) =>
        u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
    );

    assert.strictEqual(call.options?.title, "Bad Juju — status bindings");
    const byKey = new Map(call.items.map((i) => [i.label, i.description]));

    // Known magit status bindings from server/src/keymap.rs.
    assert.strictEqual(byKey.get("n"), "new change");
    assert.strictEqual(byKey.get("L"), "open log");
    assert.strictEqual(byKey.get("b c"), "create bookmark");
    assert.strictEqual(byKey.get("c w"), "describe commit (reword)");
    assert.strictEqual(byKey.get("?"), "show help");
    assert.strictEqual(byKey.get("Tab"), "toggle fold at cursor");
    // Bindings of other window types must not leak in.
    assert.ok(!byKey.has("Ctrl-c Ctrl-c"), "describe-only key listed");
    assert.ok(!byKey.has("A"), "squash-window-only key listed");
    assert.ok(!byKey.has("(save)"), "hunk-edit-only key listed");

    // The picker is exactly the server's status entries for the profile.
    const entries = await vscode.commands.executeCommand<HelpEntry[]>(
      "badjuju.help",
      "status",
    );
    assert.deepStrictEqual(
      call.items,
      entries
        .filter((e) => e.key)
        .map((e) => ({ label: e.key, description: e.description })),
    );
  });

  test("badjuju.help.open from the log buffer lists the log bindings, not the status-only ones", async () => {
    await run("badjuju.log.open");
    const call = await captureHelp((u) => u.path.endsWith("/log.jujutsu"));

    assert.strictEqual(call.options?.title, "Bad Juju — log bindings");
    const byKey = new Map(call.items.map((i) => [i.label, i.description]));
    assert.strictEqual(
      byKey.get("RET"),
      "apply revset shortcut / visit file or diff at cursor",
    );
    assert.strictEqual(
      byKey.get("Ctrl-RET"),
      "visit working-copy file at cursor",
    );
    assert.strictEqual(byKey.get("e"), "edit commit at cursor (move @)");
    assert.strictEqual(byKey.get("?"), "show help");
    assert.ok(!byKey.has("n"), "status-only 'n' (new change) listed in log");
    assert.ok(!byKey.has("L"), "status-only 'L' (open log) listed in log");
  });

  // --- badjuju.client.bookmarkPrompt ---

  test("badjuju.client.bookmarkPrompt creates the bookmark at the revision it is given, not at @", async () => {
    jj(ctx.repoPath, ["new", "-m", "bookmark target"]);
    const target = fullChangeId("@");
    jj(ctx.repoPath, ["new", "-m", "elsewhere"]);
    assert.notStrictEqual(fullChangeId("@"), target, "@ is not the target");

    const name = `e2e-code-action-${Date.now()}`;
    const pickerItems: string[] = [];
    stub({
      showQuickPick: async (items: unknown) => {
        pickerItems.push(
          ...((await items) as Array<{ label: string }>).map((i) => i.label),
        );
        return { label: "create" };
      },
      showInputBox: async () => name,
    });

    // The way a server code action invokes it: [<revision>].
    await run("badjuju.client.bookmarkPrompt", target);

    assert.deepStrictEqual(pickerItems, [
      "create",
      "move",
      "delete",
      "track",
      "forget",
    ]);
    await waitForJj(
      ctx.repoPath,
      [
        "bookmark",
        "list",
        "-T",
        'name ++ " " ++ normal_target.change_id() ++ "\\n"',
      ],
      (out) => out.split("\n").includes(`${name} ${target}`),
      `bookmark '${name}' points at ${target}`,
    );
  });

  // --- badjuju.version.open ---

  test("badjuju.version.open shows the client and server versions", async () => {
    const version = projectVersion();
    const server = await vscode.commands.executeCommand<{
      version: string;
      commit: string;
    }>("badjuju.version");
    assert.strictEqual(
      server.version,
      version,
      "the server reports the repo's version",
    );

    const messages: string[] = [];
    stub({
      showInformationMessage: async (message: unknown) => {
        messages.push(String(message));
        return undefined;
      },
    });

    await run("badjuju.version.open");

    const shown = await waitFor(
      () => messages.find((m) => m.startsWith("Bad Juju")),
      "version message",
      { describeLast: () => JSON.stringify(messages) },
    );
    assert.match(shown, new RegExp(`Client: v${escapeRegExp(version)} \\(`));
    assert.ok(
      shown.includes(`Server: v${version} (${server.commit})`),
      `message shows the server version and commit, got: ${shown}`,
    );
  });

  // --- badjuju.restartLanguageServer ---

  test("badjuju.restartLanguageServer starts a new server process and status still shows the repo", async () => {
    const before = await waitFor(() => {
      const pids = serverPids();
      return pids.length > 0 ? pids : undefined;
    }, "the language server process");

    await run("badjuju.restartLanguageServer");

    const after = serverPids();
    assert.ok(after.length > 0, "a language server is running after restart");
    assert.ok(
      after.some((pid) => !before.includes(pid)),
      `a new server process was started (before: ${before}, after: ${after})`,
    );

    const message = `After restart ${Date.now()}`;
    jj(ctx.repoPath, ["describe", "-m", message]);
    await run("badjuju.status.open");
    const status = await waitForActiveEditor(
      (u) =>
        u.scheme === "badjuju-status" && u.path.endsWith("/status.jujutsu"),
      "status after restart",
    );
    await waitForDocText(
      status.document.uri,
      (t) => t.includes(message),
      "status shows the description set after the restart",
    );
  });
});

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
