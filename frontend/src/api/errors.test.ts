import { describe, expect, it } from "vitest";

import { ApiError, ErrorCode, toDisplayMessage, unwrap } from "./errors";

describe("unwrap", () => {
  it("returns data from a success envelope", () => {
    const body = { success: true, data: { id: 1 }, error: null, meta: null };

    expect(unwrap<{ id: number }>(body, 200)).toEqual({ id: 1 });
  });

  it("returns an empty array as data rather than treating it as absent", () => {
    const body = { success: true, data: [], error: null, meta: null };

    expect(unwrap<unknown[]>(body, 200)).toEqual([]);
  });

  it("throws ApiError with the stable code from an error envelope", () => {
    const body = {
      success: false,
      data: null,
      error: { code: "not_found", message: "No existe.", details: {} },
      meta: { correlation_id: "abc-123" },
    };

    expect(() => unwrap(body, 404)).toThrowError(ApiError);

    try {
      unwrap(body, 404);
      expect.unreachable("should have thrown");
    } catch (error) {
      const apiError = error as ApiError;
      expect(apiError.code).toBe(ErrorCode.notFound);
      expect(apiError.status).toBe(404);
      expect(apiError.correlationId).toBe("abc-123");
      expect(apiError.message).toBe("No existe.");
    }
  });

  it("keeps per-field details", () => {
    const body = {
      success: false,
      data: null,
      error: {
        code: "validation_failed",
        message: "Datos inválidos.",
        details: { base_unit: ["Inmutable."] },
      },
      meta: null,
    };

    try {
      unwrap(body, 400);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as ApiError).fieldError("base_unit")).toBe("Inmutable.");
      expect((error as ApiError).fieldError("missing")).toBeUndefined();
    }
  });

  it("throws when success is false even if error is null", () => {
    const body = { success: false, data: null, error: null, meta: null };

    expect(() => unwrap(body, 500)).toThrowError(ApiError);
  });

  it("throws when the error block is present even if success is true", () => {
    // A contradictory envelope is a server bug; trusting `success` alone would
    // hand the caller a null payload typed as data.
    const body = {
      success: true,
      data: null,
      error: { code: "conflict", message: "Conflicto.", details: {} },
      meta: null,
    };

    expect(() => unwrap(body, 409)).toThrowError(ApiError);
  });

  it.each([
    ["a bare object", { id: 1 }],
    ["an array", [1, 2]],
    ["a string", "plain text"],
    ["null", null],
    ["undefined", undefined],
  ])("rejects %s as not an envelope", (_label, body) => {
    try {
      unwrap(body, 200);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as ApiError).code).toBe(ErrorCode.internalError);
      expect((error as ApiError).message).toMatch(/formato esperado/);
    }
  });

  it("falls back to the header correlation id when meta has none", () => {
    const body = {
      success: false,
      data: null,
      error: { code: "internal_error", message: "Boom.", details: {} },
      meta: null,
    };

    try {
      unwrap(body, 500, "from-header");
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as ApiError).correlationId).toBe("from-header");
    }
  });
});

describe("ApiError", () => {
  it("treats 401 and 403 as auth failures", () => {
    for (const status of [401, 403]) {
      const error = new ApiError({ code: "permission_denied", message: "x", status });
      expect(error.isAuthFailure).toBe(true);
      expect(error.isRetryable).toBe(false);
    }
  });

  it("treats not_authenticated as an auth failure whatever the status", () => {
    const error = new ApiError({
      code: ErrorCode.notAuthenticated,
      message: "x",
      status: 200,
    });

    expect(error.isAuthFailure).toBe(true);
  });

  it("treats 5xx and conflict as retryable", () => {
    expect(new ApiError({ code: "internal_error", message: "x", status: 500 }).isRetryable).toBe(
      true,
    );
    expect(new ApiError({ code: ErrorCode.conflict, message: "x", status: 409 }).isRetryable).toBe(
      true,
    );
  });

  it("does not treat a validation failure as retryable", () => {
    const error = new ApiError({ code: ErrorCode.validationFailed, message: "x", status: 400 });

    expect(error.isRetryable).toBe(false);
  });

  it("flattens a multi-message field error", () => {
    const error = new ApiError({
      code: ErrorCode.validationFailed,
      message: "x",
      status: 400,
      details: { name: ["Requerido.", "Muy corto."] },
    });

    expect(error.fieldError("name")).toBe("Requerido. Muy corto.");
  });

  it("accepts a string field error as well as an array", () => {
    const error = new ApiError({
      code: ErrorCode.validationFailed,
      message: "x",
      status: 400,
      details: { name: "Requerido." },
    });

    expect(error.fieldError("name")).toBe("Requerido.");
  });
});

describe("toDisplayMessage", () => {
  it("uses an ApiError's message", () => {
    const error = new ApiError({ code: "not_found", message: "No existe.", status: 404 });

    expect(toDisplayMessage(error)).toBe("No existe.");
  });

  it("uses a plain Error's message", () => {
    expect(toDisplayMessage(new Error("algo"))).toBe("algo");
  });

  it("falls back for a thrown non-error", () => {
    expect(toDisplayMessage("just a string")).toBe("Ocurrió un error inesperado.");
  });
});
