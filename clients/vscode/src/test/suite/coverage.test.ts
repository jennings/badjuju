/**
 * Coverage guard: every client command must be run by some E2E test (through
 * `run` in fixtures.ts) or be listed in uncovered-commands.ts.
 *
 * This is a root-level `suiteTeardown`, so it runs once after every suite.
 * It only enforces on a full run: when `--grep` (or a failing hook) leaves
 * any test unrun, it does nothing.
 */
import * as vscode from "vscode";
import { commandsRun, EXTENSION_ID } from "../fixtures";
import { UNCOVERED_COMMANDS } from "../uncovered-commands";

/**
 * Client commands registered by extension.ts but deliberately not in
 * package.json `contributes.commands` (the server invokes them from code
 * actions; they make no sense in the palette).
 */
const UNCONTRIBUTED_CLIENT_COMMANDS = ["badjuju.client.bookmarkPrompt"];

function everyTestRan(suite: Mocha.Suite): boolean {
  return (
    suite.tests.every((t) => t.state !== undefined || t.isPending()) &&
    suite.suites.every(everyTestRan)
  );
}

suiteTeardown("client command coverage", async function () {
  const root = this.test?.parent;
  if (!root || !everyTestRan(root)) return;

  const ext = vscode.extensions.getExtension(EXTENSION_ID);
  if (!ext) throw new Error(`Extension '${EXTENSION_ID}' is not installed`);
  const contributed: string[] = (
    ext.packageJSON.contributes.commands as { command: string }[]
  ).map((c) => c.command);
  const clientCommands = new Set([
    ...contributed,
    ...UNCONTRIBUTED_CLIENT_COMMANDS,
  ]);
  const registered = new Set(await vscode.commands.getCommands(true));
  const allowed = new Set(UNCOVERED_COMMANDS);

  const problems: string[] = [];
  for (const cmd of clientCommands) {
    if (!registered.has(cmd)) {
      problems.push(
        `${cmd}: in package.json but not registered by the extension`,
      );
    } else if (!commandsRun.has(cmd) && !allowed.has(cmd)) {
      problems.push(
        `${cmd}: no E2E test runs it (add a test, or list it in uncovered-commands.ts with a reason)`,
      );
    }
  }
  for (const cmd of allowed) {
    if (!clientCommands.has(cmd)) {
      problems.push(
        `${cmd}: listed in uncovered-commands.ts but is not a client command`,
      );
    } else if (commandsRun.has(cmd)) {
      problems.push(
        `${cmd}: now covered by a test; remove it from uncovered-commands.ts`,
      );
    }
  }
  if (problems.length > 0) {
    throw new Error(`Client command coverage:\n  ${problems.join("\n  ")}`);
  }
});
