export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * True when the request never reached the API — DNS failure, the host being
 * down, a blocked origin. `fetch` rejects with a TypeError for all of these
 * and gives no status, so it cannot be told apart from an HTTP error by status
 * alone.
 */
export function isUnreachable(error: unknown): boolean {
  return !(error instanceof ApiError) && error instanceof TypeError;
}

export function errorText(error: unknown): string {
  /**
   * "Failed to fetch" is what Chrome says and it means nothing to the person
   * reading it. The actual situation — the admin API is not answering — is
   * worth saying plainly, because the fix is on the server and not something
   * they can do from this screen.
   */
  if (isUnreachable(error)) return "Can't reach the admin API.";
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong.";
}
