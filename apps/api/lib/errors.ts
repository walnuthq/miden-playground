import type { Context } from "hono";
import { UpstreamError, upstreamErrorResponse } from "./upstream.ts";

type ClientErrorStatus = 400 | 401 | 403 | 404 | 413;

// A request the client got wrong: answered with its status and message.
export class HttpError extends Error {
  readonly status: ClientErrorStatus;
  constructor(status: ClientErrorStatus, message: string) {
    super(message);
    this.status = status;
  }
}

export const badRequest = (message: string) => new HttpError(400, message);
export const unauthorized = (message: string) => new HttpError(401, message);
export const forbidden = (message: string) => new HttpError(403, message);
export const notFound = (message: string) => new HttpError(404, message);
export const tooLarge = (message: string) => new HttpError(413, message);

// What api-compile and api-registry refuse for a reason the caller can act
// on: a project that doesn't build, a resource that isn't there, a root
// already verified.
const UPSTREAM_CLIENT_ERRORS = new Set([400, 404, 409]);

// The status and text an error is answered with. An upstream refusal keeps
// its status; any other upstream error is a 500 with its message. Anything
// unexpected (a database error, a bug) is a 500 without its message: that
// goes to the logs.
export const errorStatusAndMessage = (
  error: unknown,
): { status: number; message: string } => {
  if (error instanceof HttpError) {
    return { status: error.status, message: error.message };
  }
  if (error instanceof UpstreamError) {
    return {
      status: UPSTREAM_CLIENT_ERRORS.has(error.status) ? error.status : 500,
      message: error.message,
    };
  }
  return { status: 500, message: "Error: Internal server error." };
};

export const errorResponse = (c: Context, error: unknown) => {
  console.error(error);
  const upstream = upstreamErrorResponse(error);
  if (upstream) {
    return upstream;
  }
  const { status, message } = errorStatusAndMessage(error);
  return c.text(message, status as ClientErrorStatus | 409 | 500);
};
