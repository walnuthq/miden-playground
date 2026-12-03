// An execution error as the playground reads it: the SDK's message, cleaned,
// and the structured fields the SDK attaches to it. SDK-free: the error
// crosses the SDK's worker boundary, so its fields are read defensively.

// A failed assertion, as the SDK reports it in `error.masm`
// (`MasmExecutionDiagnostic`): the code is the first felt of the Blake3 hash
// of the assertion's message, in decimal. The VM gives the message itself
// only when it has it (`assertionMessage`), which SDK 0.19.0 never did on
// the paths the playground runs (spec/sdk-features/n2-structured-errors.md).
export type ExecutionAssertion = {
  errorCode: string;
  message?: string;
};

export type ExecutionError = {
  message: string;
  // The SDK's error code (`TRANSACTION_EXECUTION_FAILED`, …).
  code?: string;
  assertion?: ExecutionAssertion;
};

// An execution error as the SDK reports it, without miette's hint and its
// debug formatting: the diagnostic's message alone.
export const cleanExecutionError = (error: string) =>
  error
    .split("\n")
    .filter((line) => !line.startsWith("NOTE: If you're looking for the fancy"))
    .map((line) =>
      line.replace(/^Diagnostic \{ message: "(.*)", labels: .*$/, "$1"),
    )
    .join("\n")
    .trim();

const asRecord = (value: unknown) =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : undefined;

const stringField = (
  record: Record<string, unknown> | undefined,
  key: string,
) => (typeof record?.[key] === "string" ? (record[key] as string) : undefined);

const assertionOf = (
  record: Record<string, unknown> | undefined,
): ExecutionAssertion | undefined => {
  const masm = asRecord(record?.masm);
  const errorCode = stringField(masm, "errorCode");
  if (!errorCode) {
    return undefined;
  }
  const message = stringField(masm, "assertionMessage");
  return message ? { errorCode, message } : { errorCode };
};

export const executionError = (error: unknown): ExecutionError => {
  const record = asRecord(error);
  // A wrapper keeps the SDK's error as its `cause`: one level is looked into.
  const cause = asRecord(record?.cause);
  const message = cleanExecutionError(
    typeof error === "string"
      ? error
      : (stringField(record, "message") ?? String(error)),
  );
  const code = stringField(record, "code") ?? stringField(cause, "code");
  const assertion = assertionOf(record) ?? assertionOf(cause);
  return {
    message,
    ...(code ? { code } : {}),
    ...(assertion ? { assertion } : {}),
  };
};
