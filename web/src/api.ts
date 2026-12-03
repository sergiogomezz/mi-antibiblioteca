// Error messages are English message keys; the UI translates them with t().
// Server details (in Spanish) pass through unchanged so t() can map them back.
export const networkErrorMessage = "Could not connect to the library. Check that the app is running and try again.";
export const genericErrorMessage = "We could not complete the operation.";
const fieldMessages: Record<string, string> = {
  isbn: "Enter a valid ISBN-10 or ISBN-13.",
  amazon_url: "Paste an HTTPS Amazon product link (containing /dp/ or /gp/product/).",
};

/** Turns a raw error response body (JSON or not) into a message key. */
export function errorMessageFromBody(body: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return genericErrorMessage;
  }
  const detail = (parsed as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const field = detail[0]?.loc?.at?.(-1);
    if (typeof field === "string" && Object.hasOwn(fieldMessages, field)) return fieldMessages[field];
  }
  return genericErrorMessage;
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...options?.headers },
    });
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw error;
    // fetch only rejects when the request never got a response (server stopped, offline).
    throw new Error(networkErrorMessage);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(errorMessageFromBody(body));
  }
  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error(genericErrorMessage);
  }
}
