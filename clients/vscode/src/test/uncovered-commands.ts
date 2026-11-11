/**
 * Client commands that no E2E test runs yet. The coverage guard
 * (suite/coverage.test.ts) fails if a client command is neither run by a test
 * nor listed here, and also if a listed command IS run, so this list can only
 * shrink. Remove an entry in the same change that adds its test.
 */
export const UNCOVERED_COMMANDS: readonly string[] = [
  // Squash workflow — #102
  "badjuju.cancel.run",
  "badjuju.squash.edit_hunk.cursor",
  "badjuju.squash.file",
  "badjuju.squash.select_all.run",
  "badjuju.squash.select_none.run",
  "badjuju.squash.toggle.cursor",
  "badjuju.unsquash.file",
  // Remotes — #103
  "badjuju.fetch.run",
  "badjuju.push.forceWithLease",
  "badjuju.push.normal",
  // Everything else — #104
  "badjuju.client.bookmarkPrompt",
  "badjuju.describe.finalize",
  "badjuju.help.open",
  "badjuju.next.edit",
  "badjuju.prev.edit",
  "badjuju.restartLanguageServer",
  "badjuju.ret.dispatch",
  "badjuju.version.open",
];
