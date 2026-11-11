/**
 * Cursor-targeted commands must act on the commit under the cursor, not on @.
 *
 * Every row runs from both the status and the log buffer against the chain
 * P (the suite's starting @) → A → B → C, with @ = C. The cursor goes on B's
 * line, the command runs, and the row asserts through jj that B was the
 * target. Adding a cursor command means adding one row.
 */
import * as assert from "node:assert";
import * as vscode from "vscode";
import {
  jj,
  placeCursorOn,
  saveDescribeMessage,
  useIsolatedRepo,
  useWindowStubs,
  type WindowStubs,
  waitFor,
  waitForActiveEditor,
  waitForDocText,
  waitForJj,
  waitForVisibleEditor,
} from "../fixtures";

type Buffer = "status" | "log";

interface Chain {
  /** Full change ids. */
  P: string;
  A: string;
  B: string;
  C: string;
}

interface RowContext {
  repoPath: string;
  chain: Chain;
  stub: (stubs: WindowStubs) => void;
  /** Reopen the starting buffer and put the cursor on `changeId`'s line. */
  cursorOn: (changeId: string) => Promise<void>;
}

interface Row {
  name: string;
  run: (ctx: RowContext) => Promise<void>;
}

const short = (changeId: string) => changeId.slice(0, 8);

const revOf = (repoPath: string, rev: string, template = "change_id") =>
  jj(repoPath, ["log", "-r", rev, "--no-graph", "-T", template]);

/** Wait until `rev` resolves to change id `expected`. */
const waitForRev = (
  repoPath: string,
  rev: string,
  expected: string,
  what: string,
) =>
  waitForJj(
    repoPath,
    ["log", "-r", rev, "--no-graph", "-T", "change_id"],
    (id) => id === expected,
    what,
  );

const ROWS: Row[] = [
  {
    name: "badjuju.describe.open + save describes B",
    async run({ repoPath, chain }) {
      await vscode.commands.executeCommand("badjuju.describe.open");
      await saveDescribeMessage("described via cursor");
      await waitForJj(
        repoPath,
        ["log", "-r", chain.B, "--no-graph", "-T", "description"],
        (d) => d.trim() === "described via cursor",
        "B's description changed",
      );
    },
  },
  {
    name: "badjuju.new.open creates a child of B",
    async run({ repoPath, chain }) {
      await vscode.commands.executeCommand("badjuju.new.open");
      await waitForRev(repoPath, "@-", chain.B, "new @ is a child of B");
    },
  },
  {
    name: "badjuju.edit.cursor edits B",
    async run({ repoPath, chain }) {
      await vscode.commands.executeCommand("badjuju.edit.cursor");
      await waitForRev(repoPath, "@", chain.B, "@ is B");
    },
  },
  {
    name: "badjuju.abandon.cursor abandons B",
    async run({ repoPath, chain }) {
      await vscode.commands.executeCommand("badjuju.abandon.cursor");
      await waitForRev(
        repoPath,
        `${chain.C}-`,
        chain.A,
        "C was reparented onto A",
      );
      assert.strictEqual(
        jj(repoPath, [
          "log",
          "-r",
          `present(${chain.B})`,
          "--no-graph",
          "-T",
          "change_id",
        ]),
        "",
        "B is gone",
      );
    },
  },
  {
    name: "badjuju.diff.cursor opens B's change diff",
    async run({ chain }) {
      await vscode.commands.executeCommand("badjuju.diff.cursor");
      await waitForVisibleEditor(
        (u) => u.scheme === "badjuju-diff" && u.path === `/change/${chain.B}`,
        `badjuju-diff:///change/${chain.B}`,
      );
    },
  },
  {
    name: "badjuju.diff.cursor.commit opens B's commit diff",
    async run({ repoPath, chain }) {
      const commitB = revOf(repoPath, chain.B, "commit_id");
      await vscode.commands.executeCommand("badjuju.diff.cursor.commit");
      await waitForVisibleEditor(
        (u) => u.scheme === "badjuju-diff" && u.path === `/commit/${commitB}`,
        `badjuju-diff:///commit/${commitB}`,
      );
    },
  },
  {
    name: "badjuju.squash.commit.cursor selects B as the squash source",
    async run({ chain, stub }) {
      const messages: string[] = [];
      stub({
        showInformationMessage: async (msg: unknown) => {
          messages.push(String(msg));
          return undefined;
        },
      });
      await vscode.commands.executeCommand("badjuju.squash.commit.cursor");
      await waitFor(
        () =>
          messages.some((m) =>
            m.includes(`Pending squash source: ${short(chain.B)}`),
          ),
        `"Pending squash source: ${short(chain.B)}" message`,
        { describeLast: () => JSON.stringify(messages) },
      );
    },
  },
  {
    name: "badjuju.rebase.source.cursor makes B the rebase source",
    async run({ repoPath, chain, cursorOn }) {
      await vscode.commands.executeCommand("badjuju.rebase.source.cursor", {
        mode: "source",
      });
      // Finish the rebase onto P so the effect is visible in jj.
      await cursorOn(chain.P);
      await vscode.commands.executeCommand("badjuju.rebase.commit.cursor", {
        insert: "onto",
      });
      await waitForRev(
        repoPath,
        `${chain.B}-`,
        chain.P,
        "B (with C) was rebased onto P",
      );
      await waitForRev(repoPath, `${chain.C}-`, chain.B, "C still sits on B");
    },
  },
  {
    name: "badjuju.rebase.commit.cursor makes B the rebase destination",
    async run({ repoPath, chain, cursorOn }) {
      // Source C (revisions mode), then insert it before the cursor commit B.
      await cursorOn(chain.C);
      await vscode.commands.executeCommand("badjuju.rebase.source.cursor", {
        mode: "revisions",
      });
      await cursorOn(chain.B);
      await vscode.commands.executeCommand("badjuju.rebase.commit.cursor", {
        insert: "before",
      });
      await waitForRev(
        repoPath,
        `${chain.B}-`,
        chain.C,
        "C was inserted before B",
      );
      await waitForRev(repoPath, `${chain.C}-`, chain.A, "C now sits on A");
    },
  },
  {
    name: "badjuju.bookmark.prompt (create) creates the bookmark at B",
    async run({ repoPath, chain, stub }) {
      stub({
        showQuickPick: async () => ({ label: "create" }),
        showInputBox: async () => "cursor-bookmark",
      });
      await vscode.commands.executeCommand("badjuju.bookmark.prompt");
      await waitForRev(
        repoPath,
        "cursor-bookmark",
        chain.B,
        "bookmark points at B",
      );
    },
  },
];

suite(
  "E2E: cursor-targeted commands act on the commit under the cursor",
  () => {
    const ctx = useIsolatedRepo();
    const stub = useWindowStubs();

    /**
     * Focus the status/log buffer (opening it if needed), wait until it lists
     * `changeId`, and put the cursor on that commit's line.
     */
    async function focusBufferOn(
      buffer: Buffer,
      changeId: string,
    ): Promise<void> {
      const open = vscode.window.visibleTextEditors.find((e) =>
        e.document.uri.path.endsWith(`/${buffer}.jujutsu`),
      );
      if (open) {
        await vscode.window.showTextDocument(open.document, open.viewColumn);
      } else {
        await vscode.commands.executeCommand(`badjuju.${buffer}.open`);
      }
      const editor = await waitForActiveEditor(
        (u) => u.path.endsWith(`/${buffer}.jujutsu`),
        `${buffer} buffer`,
      );
      const needle = short(changeId);
      await waitForDocText(
        editor.document.uri,
        (t) => t.includes(needle),
        `${buffer} buffer lists ${needle}`,
      );
      placeCursorOn(editor, needle);
    }

    for (const buffer of ["status", "log"] as const) {
      for (const row of ROWS) {
        test(`${row.name} (from ${buffer})`, async () => {
          const P = revOf(ctx.repoPath, "@");
          jj(ctx.repoPath, ["new", "-m", "commit A"]);
          const A = revOf(ctx.repoPath, "@");
          jj(ctx.repoPath, ["new", "-m", "commit B"]);
          const B = revOf(ctx.repoPath, "@");
          jj(ctx.repoPath, ["new", "-m", "commit C"]);
          const C = revOf(ctx.repoPath, "@");
          const chain = { P, A, B, C };

          await focusBufferOn(buffer, B);
          try {
            await row.run({
              repoPath: ctx.repoPath,
              chain,
              stub,
              cursorOn: (changeId) => focusBufferOn(buffer, changeId),
            });
          } catch (e) {
            // Name the chain and show the resulting graph so a failure says
            // which commit the command hit instead.
            const names = Object.entries(chain)
              .map(([k, id]) => `${k}=${short(id)}`)
              .join(" ");
            const graph = jj(ctx.repoPath, [
              "log",
              "-r",
              "all()",
              "-T",
              'change_id.short(8) ++ " " ++ description.first_line() ++ " " ++ bookmarks ++ "\\n"',
            ]);
            (e as Error).message += `\nChain: ${names}\nRepo:\n${graph}`;
            throw e;
          }
        });
      }
    }
  },
);
