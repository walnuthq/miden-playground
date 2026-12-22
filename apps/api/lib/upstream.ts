import { API_COMPILE_URL, API_REGISTRY_URL } from "./constants.ts";

// A failed call to api-compile or api-registry, with the status it answered, or
// to the bucket of compiled packages (lib/masp-store.ts, a 502).
// When it could not be reached, or did not answer with JSON, the status is 502.
export class UpstreamError extends Error {
  readonly status: number;
  readonly retryAfter?: string;
  constructor(message: string, status: number, retryAfter?: string) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

// api-registry answers 409 once a project compiled to the resource's root
// and that verification is already recorded: verified, though not by this
// request.
export const isAlreadyVerified = (error: unknown) =>
  error instanceof UpstreamError && error.status === 409;

const fetchUpstream = async <T>(
  service: string,
  url: string,
  init?: RequestInit,
): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    // Let a request aborted by the client fail as such.
    if (init?.signal?.aborted) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new UpstreamError(`${service} is unreachable: ${message}`, 502);
  }
  // Error pages from Cloudflare or the container runtime are not JSON.
  const data = (await response.json().catch(() => undefined)) as
    | { error?: string }
    | undefined;
  if (!response.ok) {
    throw new UpstreamError(
      data?.error ?? `${service} responded ${response.status}`,
      response.status,
      response.headers.get("Retry-After") ?? undefined,
    );
  }
  if (data === undefined) {
    throw new UpstreamError(`${service} answered with invalid JSON`, 502);
  }
  return data as T;
};

export const fetchApiCompile = <T>(path: string, init?: RequestInit) =>
  fetchUpstream<T>("api-compile", `${API_COMPILE_URL}${path}`, init);

export const fetchApiRegistry = <T>(path: string, init?: RequestInit) =>
  fetchUpstream<T>("api-registry", `${API_REGISTRY_URL}${path}`, init);

// The upstream refusals a retry may pass: the client is over its rate limit
// (429), or the service was unreachable (502), busy (503) or too slow (504).
const TEMPORARY_STATUSES = new Set([429, 502, 503, 504]);

// Answers a temporary refusal with the same status and its `Retry-After`, so a
// client can tell it from a failed compilation or verification.
export const upstreamErrorResponse = (error: unknown) => {
  if (
    !(error instanceof UpstreamError) ||
    !TEMPORARY_STATUSES.has(error.status)
  ) {
    return undefined;
  }
  return new Response(error.message, {
    status: error.status,
    headers: error.retryAfter ? { "Retry-After": error.retryAfter } : {},
  });
};
