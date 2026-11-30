export class MandolinChordError extends Error {
  /**
   * @param {string} code Stable, machine-readable error code.
   * @param {string} message User-facing Japanese message.
   * @param {Record<string, unknown>} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'MandolinChordError';
    this.code = code;
    this.details = details;
  }
}
