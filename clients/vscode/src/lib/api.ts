/**
 * Value returned from `activate()` and exposed as `extension.exports`.
 * Tests await `ready` instead of sleeping for the LSP handshake.
 */
export interface BadjujuApi {
  /** Resolves once the language client has started and initialized. */
  readonly ready: Promise<void>;
}
