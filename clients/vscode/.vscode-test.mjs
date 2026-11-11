import { execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@vscode/test-cli";

// Pre-create a jj git repo so the extension's LSP server initializes with a
// real workspace root. Must happen before VS Code launches since vscode.openFolder
// reloads the window and kills the running test suite.
const e2eWorkspace = mkdtempSync(join(tmpdir(), "badjuju-e2e-"));
execSync("jj git init --quiet", {
  cwd: e2eWorkspace,
  env: { ...process.env, JJ_USER: "Test User", JJ_EMAIL: "test@example.com" },
});

// Pin the VS Code build the E2E suite runs against. Without a pin,
// @vscode/test-cli downloads whatever is "stable" today, so an upstream
// release can break the suite with no change in this repo (1.145 renamed the
// macOS executable from Electron to Code, for example). To bump: change this
// value, run `redo clients/vscode/test`, and commit the new version together
// with any @vscode/test-electron upgrade it needs. Keep it >= engines.vscode
// in package.json.
const VSCODE_VERSION = "1.145.3";

export default defineConfig({
  files: "out/test/suite/**/*.test.js",
  version: VSCODE_VERSION,
  extensionDevelopmentPath: ".",
  workspaceFolder: e2eWorkspace,
  launchArgs: ["--headless", "--disable-gpu"],
  mocha: {
    ui: "tdd",
    timeout: 30_000,
    color: true,
  },
  env: { BADJUJU_E2E_WORKSPACE: e2eWorkspace },
});
