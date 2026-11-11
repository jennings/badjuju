/**
 * E2E test fixtures for the Bad Juju VS Code extension.
 *
 * The jj repo used by E2E tests is pre-created in .vscode-test.mjs before
 * VS Code launches (so the LSP server picks it up at initialize time). The
 * path is passed via the BADJUJU_E2E_WORKSPACE env variable. Every suite
 * shares that one repo, so each suite calls `useIsolatedRepo()` to put the
 * repo back the way it found it:
 *
 *   suite("My E2E suite", () => {
 *     const ctx = useIsolatedRepo();
 *
 *     test("something works", async () => {
 *       await vscode.commands.executeCommand("badjuju.status.open");
 *       const editor = await waitForActiveEditor(
 *         (u) => u.path.endsWith("/status.jujutsu"),
 *         "status editor",
 *       );
 *       // ...assert on editor.document and on jj(ctx.repoPath, [...])
 *     });
 *   });
 *
 * Waiting rules: never sleep for a fixed time to let something happen. Wait
 * for the effect with `waitFor` and friends; they throw a descriptive error
 * on timeout. The only fixed wait allowed is `quietPeriod`, for asserting
 * that something does NOT happen.
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import * as vscode from "vscode";
import type { BadjujuApi } from "../lib/api";

export const EXTENSION_ID = "turbocharged.badjuju-vcs";

const JJ_ENV = {
  ...process.env,
  JJ_USER: "Test User",
  JJ_EMAIL: "test@example.com",
};

export interface RepoContext {
  readonly repoPath: string;
}

function e2eRepoPath(): string {
  const repoPath = process.env.BADJUJU_E2E_WORKSPACE;
  if (!repoPath) {
    throw new Error(
      "BADJUJU_E2E_WORKSPACE is not set. " +
        "Make sure tests run via vscode-test with the .vscode-test.mjs config.",
    );
  }
  return repoPath;
}

/**
 * Activate the extension (if needed) and wait until its language client has
 * finished the LSP initialize handshake.
 */
export async function extensionReady(): Promise<void> {
  const ext = vscode.extensions.getExtension<BadjujuApi>(EXTENSION_ID);
  if (!ext) throw new Error(`Extension '${EXTENSION_ID}' is not installed`);
  const api = await ext.activate();
  await api.ready;
}

/**
 * Ids of every command tests ran through `run`. The coverage guard
 * (suite/coverage.test.ts) compares it with the extension's client commands.
 */
export const commandsRun = new Set<string>();

/**
 * Run a VS Code command the way a keybinding or the palette would, and record
 * it for the coverage guard. Use this, not `vscode.commands.executeCommand`,
 * for every `badjuju.*` command a test exercises.
 */
export function run<T = unknown>(
  command: string,
  ...args: unknown[]
): Thenable<T> {
  commandsRun.add(command);
  return vscode.commands.executeCommand<T>(command, ...args);
}

/** Id of the repo's current jj operation (jj snapshots the working copy first). */
export function currentOperation(repoPath: string): string {
  return jj(repoPath, ["op", "log", "-n1", "--no-graph", "-T", "id"]);
}

/**
 * Register hooks that isolate the calling suite and each of its tests:
 *
 * - suiteSetup: wait for the extension, record the repo's operation.
 * - setup: close all editors, record the repo's operation.
 * - teardown / suiteTeardown: close all editors, cancel any pending
 *   squash/rebase selection held by the server, and `jj op restore` the
 *   recorded operation. That also reverts working-copy files the test wrote.
 *
 * Call it first in the `suite()` body so its suiteSetup runs before the
 * suite's own (which may write files that should be undone afterwards).
 */
export function useIsolatedRepo(): RepoContext {
  const repoPath = e2eRepoPath();
  let suiteOp = "";
  let testOp = "";
  suiteSetup(async () => {
    await extensionReady();
    suiteOp = currentOperation(repoPath);
  });
  setup(async () => {
    await closeAllEditors();
    testOp = currentOperation(repoPath);
  });
  teardown(async () => {
    await closeAllEditors();
    // Server-side command (auto-registered by the language client), not
    // the client's `badjuju.cancel.run` wrapper: clears pending squash and
    // rebase sources without opening an editor.
    await vscode.commands.executeCommand("badjuju.cancel");
    jj(repoPath, ["op", "restore", testOp]);
  });
  suiteTeardown(async () => {
    await closeAllEditors();
    jj(repoPath, ["op", "restore", suiteOp]);
  });
  return { repoPath };
}

/**
 * Put the cursor at the start of the first line of `editor` containing
 * `needle`, failing (with the buffer text) if there is none.
 */
export function placeCursorOn(editor: vscode.TextEditor, needle: string): void {
  const line = editor.document
    .getText()
    .split("\n")
    .findIndex((l) => l.includes(needle));
  if (line < 0) {
    throw new Error(
      `no line containing ${JSON.stringify(needle)} in ${editor.document.uri}:\n${editor.document.getText()}`,
    );
  }
  const pos = new vscode.Position(line, 0);
  editor.selection = new vscode.Selection(pos, pos);
}

/**
 * After `badjuju.describe.open`: wait for the describe buffer, replace its
 * message body with `message`, and save it (which runs `jj describe`).
 */
export async function saveDescribeMessage(message: string): Promise<void> {
  const { document: doc } = await waitForActiveEditor(
    (u) => u.path.endsWith("/describe.jujutsu"),
    "describe.jujutsu",
  );
  // The buffer must show what the server just wrote for this commit, not a
  // stale copy from an earlier describe session.
  const onDisk = readFileSync(doc.uri.fsPath, "utf-8");
  await waitForDocText(
    doc.uri,
    (t) => t === onDisk,
    "describe buffer matches the file on disk",
  );
  // Replace only the description body (before the first "JJ:" line).
  const separatorLine = doc
    .getText()
    .split("\n")
    .findIndex((l) => l.startsWith("JJ:"));
  const endPos =
    separatorLine >= 0
      ? new vscode.Position(separatorLine, 0)
      : new vscode.Position(doc.lineCount, 0);
  const edit = new vscode.WorkspaceEdit();
  edit.replace(
    doc.uri,
    new vscode.Range(new vscode.Position(0, 0), endPos),
    `${message}\n`,
  );
  if (!(await vscode.workspace.applyEdit(edit))) {
    throw new Error(`could not apply describe edit to ${doc.uri}`);
  }
  await doc.save();
}

/**
 * Poll `probe` until it returns a value other than `undefined`/`false`, then
 * return it. Throws after `timeoutMs`, naming `what` and the last value seen
 * by `describeLast` so failures say what was expected and what happened.
 */
export async function waitFor<T>(
  probe: () => T | undefined | false | Promise<T | undefined | false>,
  what: string,
  opts: { timeoutMs?: number; describeLast?: () => string } = {},
): Promise<T> {
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value !== undefined && value !== false) return value;
    if (Date.now() >= deadline) {
      const last = opts.describeLast
        ? `\nLast seen: ${opts.describeLast()}`
        : "";
      throw new Error(
        `Timed out after ${timeoutMs}ms waiting for ${what}${last}`,
      );
    }
    await sleep(50);
  }
}

/** Wait until the active editor's URI satisfies `predicate`. */
export function waitForActiveEditor(
  predicate: (uri: vscode.Uri) => boolean,
  what: string,
  timeoutMs?: number,
): Promise<vscode.TextEditor> {
  return waitFor(
    () => {
      const editor = vscode.window.activeTextEditor;
      return editor && predicate(editor.document.uri) ? editor : undefined;
    },
    `active editor: ${what}`,
    {
      timeoutMs,
      describeLast: () =>
        vscode.window.activeTextEditor?.document.uri.toString() ?? "(none)",
    },
  );
}

/**
 * Wait until any visible editor (including non-focused side-by-side columns)
 * satisfies `predicate`. Use for commands that open beside the current editor.
 */
export function waitForVisibleEditor(
  predicate: (uri: vscode.Uri) => boolean,
  what: string,
  timeoutMs?: number,
): Promise<vscode.TextEditor> {
  return waitFor(
    () =>
      vscode.window.visibleTextEditors.find((e) => predicate(e.document.uri)),
    `visible editor: ${what}`,
    {
      timeoutMs,
      describeLast: () =>
        vscode.window.visibleTextEditors
          .map((e) => e.document.uri.toString())
          .join(", ") || "(none)",
    },
  );
}

/**
 * Wait until the text of the document at `uri` satisfies `predicate`.
 * Virtual documents (badjuju-status:, badjuju-diff:) fill in asynchronously
 * and refresh through their content providers, so poll rather than read once.
 */
export async function waitForDocText(
  uri: vscode.Uri,
  predicate: (text: string) => boolean,
  what: string,
  timeoutMs?: number,
): Promise<string> {
  let last = "";
  return waitFor(
    async () => {
      last = (await vscode.workspace.openTextDocument(uri)).getText();
      return predicate(last) ? last : undefined;
    },
    `document ${uri.toString()}: ${what}`,
    { timeoutMs, describeLast: () => JSON.stringify(last.slice(0, 400)) },
  );
}

/** Wait until `jj <args>` output satisfies `predicate`; returns the output. */
export function waitForJj(
  repoPath: string,
  args: string[],
  predicate: (out: string) => boolean,
  what: string,
  timeoutMs?: number,
): Promise<string> {
  let last = "";
  return waitFor(
    () => {
      last = jj(repoPath, args);
      return predicate(last) ? last : undefined;
    },
    `jj ${args.join(" ")}: ${what}`,
    { timeoutMs, describeLast: () => JSON.stringify(last.slice(0, 400)) },
  );
}

/**
 * Fixed wait used ONLY to assert that something does not happen (e.g. a
 * cancelled prompt opens nothing). `reason` documents what is being given a
 * chance to (wrongly) occur.
 */
export async function quietPeriod(ms: number, _reason: string): Promise<void> {
  await sleep(ms);
}

type StubbableWindowFn =
  | "showInputBox"
  | "showQuickPick"
  | "showInformationMessage"
  | "showWarningMessage"
  | "showErrorMessage";

/**
 * Stand-ins for `vscode.window` prompt/message functions. Typed loosely
 * because the real functions are overloaded; tests only care about the
 * arguments they inspect and the value they return.
 */
export type WindowStubs = Partial<
  Record<StubbableWindowFn, (...args: unknown[]) => unknown>
>;

/**
 * Register a teardown that restores `vscode.window` prompt functions, and
 * return a function that replaces them for the current test. Call in the
 * `suite()` body.
 */
export function useWindowStubs(): (stubs: WindowStubs) => void {
  // Unchecked cast: the window namespace is a plain mutable object at
  // runtime; the typed API just doesn't expose assignment.
  const win = vscode.window as unknown as Record<StubbableWindowFn, unknown>;
  const names: StubbableWindowFn[] = [
    "showInputBox",
    "showQuickPick",
    "showInformationMessage",
    "showWarningMessage",
    "showErrorMessage",
  ];
  const originals = names.map((name) => [name, win[name]] as const);
  teardown(() => {
    for (const [name, fn] of originals) win[name] = fn;
  });
  return (stubs) => Object.assign(win, stubs);
}

/**
 * Run a jj command in repoPath and return trimmed stdout. Used in tests to
 * arrange and assert repo state around VS Code commands.
 */
export function jj(repoPath: string, args: string[]): string {
  const result = spawnSync("jj", ["--no-pager", "--color=never", ...args], {
    cwd: repoPath,
    env: JJ_ENV,
    encoding: "utf-8",
  });
  if (result.status !== 0) {
    throw new Error(`jj ${args.join(" ")} failed:\n${result.stderr}`);
  }
  return result.stdout.trim();
}

/** Close every editor and wait until no tabs remain. */
export async function closeAllEditors(): Promise<void> {
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  await waitFor(
    () => vscode.window.tabGroups.all.every((g) => g.tabs.length === 0),
    "all editor tabs to close",
  );
}
