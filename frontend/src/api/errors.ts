/**
 * Errors, and unwrapping the response envelope.
 *
 * The backend returns one shape for everything:
 *
 *   { success, data, error: { code, message, details }, meta: { correlation_id } }
 *
 * `code` is a stable machine identifier and is safe to branch on. `message` is
 * operator-facing Spanish and must never be branched on.
 *
 * On why there is no Zod schema here: the project's TypeScript rules reach for
 * Zod at boundaries, and that is right when the boundary is untyped. This one
 * is not -- `schema.d.ts` is generated from the server's own OpenAPI contract,
 * and CI fails if the two drift. Hand-writing Zod schemas beside it would
 * recreate exactly the duplication that let the contract lie in the first
 * place. What generated types cannot do is check at runtime, so `unwrap` below
 * verifies the envelope's own shape before trusting it.
 */

/** Error codes the backend declares. Mirrors `apps.core.api.envelope.ErrorCode`. */
export const ErrorCode = {
  validationFailed: "validation_failed",
  notFound: "not_found",
  permissionDenied: "permission_denied",
  notAuthenticated: "not_authenticated",
  methodNotAllowed: "method_not_allowed",
  conflict: "conflict",
  throttled: "throttled",
  idempotencyKeyReused: "idempotency_key_reused",
  unitConversionFailed: "unit_conversion_failed",
  internalError: "internal_error",
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Per-field errors, keyed by field name, as the backend sends them. */
export type FieldErrors = Record<string, string[] | string>;

export interface ApiErrorPayload {
  code: string;
  message: string;
  details: FieldErrors;
}

/**
 * A failure the API reported, or a transport failure dressed in the same shape
 * so that callers only ever handle one error type.
 */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: FieldErrors;
  readonly correlationId: string | undefined;

  constructor(args: {
    code: string;
    message: string;
    status: number;
    details?: FieldErrors;
    correlationId?: string | undefined;
    cause?: unknown;
  }) {
    // Keep the underlying failure attached. Swallowing it makes a transport
    // error indistinguishable from a bug in this file, which cost real
    // debugging time once already.
    super(args.message, args.cause === undefined ? undefined : { cause: args.cause });
    this.name = "ApiError";
    this.code = args.code;
    this.status = args.status;
    this.details = args.details ?? {};
    this.correlationId = args.correlationId;
  }

  /** True when signing in again could plausibly fix this. */
  get isAuthFailure(): boolean {
    return this.code === ErrorCode.notAuthenticated || this.status === 401 || this.status === 403;
  }

  /** True when retrying the identical request could plausibly succeed. */
  get isRetryable(): boolean {
    return this.status >= 500 || this.code === ErrorCode.conflict;
  }

  /** Field errors for one field, flattened for display. */
  fieldError(field: string): string | undefined {
    const value = this.details[field];
    if (value === undefined) return undefined;
    return Array.isArray(value) ? value.join(" ") : value;
  }
}

/** The envelope, as a runtime-checkable shape. */
interface Envelope<T> {
  success: boolean;
  data: T;
  error: ApiErrorPayload | null;
  meta: { correlation_id?: string } | null;
}

function isEnvelope(value: unknown): value is Envelope<unknown> {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    "success" in candidate && "data" in candidate && "error" in candidate && "meta" in candidate
  );
}

/**
 * Pull `data` out of an envelope, or throw an {@link ApiError}.
 *
 * Deliberately strict: an unenveloped body means the client and server
 * disagree about the contract, which is a bug to surface loudly rather than a
 * payload to guess at.
 */
export function unwrap<T>(body: unknown, status: number, correlationId?: string): T {
  if (!isEnvelope(body)) {
    throw new ApiError({
      code: ErrorCode.internalError,
      message: "La respuesta del servidor no tiene el formato esperado.",
      status,
      correlationId,
    });
  }

  const envelopeCorrelationId = body.meta?.correlation_id ?? correlationId;

  if (!body.success || body.error) {
    const payload = body.error;
    throw new ApiError({
      code: payload?.code ?? ErrorCode.internalError,
      message: payload?.message ?? "Ocurrió un error inesperado.",
      status,
      details: payload?.details ?? {},
      correlationId: envelopeCorrelationId,
    });
  }

  return body.data as T;
}

/** A message safe to show an operator, for any thrown value. */
export function toDisplayMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Ocurrió un error inesperado.";
}
