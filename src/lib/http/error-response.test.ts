import { describe, expect, it, vi } from "vitest";
import { InstagramGraphApiError } from "@/lib/instagram/index.server";
import { resolveApiErrorStatus, toApiErrorResponse } from "./error-response";
import { ApiUnauthorizedError, ApiValidationError } from "./errors";

describe("共通 HTTP エラーマッピング (resolveApiErrorStatus / toApiErrorResponse)", () => {
  it.each<Readonly<{ label: string; error: unknown; expectedStatus: number }>>([
    {
      label: "ApiValidationError は 400",
      error: new ApiValidationError("入力値が不正です"),
      expectedStatus: 400,
    },
    {
      label: "JSON パースの SyntaxError は 400",
      error: new SyntaxError("Unexpected token"),
      expectedStatus: 400,
    },
    {
      label: "ApiUnauthorizedError (未ログイン) は 401",
      error: new ApiUnauthorizedError("未ログインです"),
      expectedStatus: 401,
    },
    {
      label: "ApiUnauthorizedError (トークン欠落) は 401",
      error: new ApiUnauthorizedError("Instagram access token not found in session"),
      expectedStatus: 401,
    },
    {
      label: "後方互換の未ログイン Error は 401",
      error: new Error("未ログインです"),
      expectedStatus: 401,
    },
    {
      label: "InstagramGraphApiError (auth) は 401",
      error: new InstagramGraphApiError({ message: "Expired", status: 400, kind: "auth" }),
      expectedStatus: 401,
    },
    {
      label: "InstagramGraphApiError (rate_limit) は 429",
      error: new InstagramGraphApiError({ message: "Rate limit", status: 429, kind: "rate_limit" }),
      expectedStatus: 429,
    },
    {
      label: "InstagramGraphApiError (upstream) は 502",
      error: new InstagramGraphApiError({ message: "Bad gateway", status: 502, kind: "upstream" }),
      expectedStatus: 502,
    },
    {
      label: "InstagramGraphApiError (timeout) は 504",
      error: new InstagramGraphApiError({ message: "Timeout", status: 504, kind: "timeout" }),
      expectedStatus: 504,
    },
    {
      label: "一般的な Error は 500",
      error: new Error("Unexpected internal failure"),
      expectedStatus: 500,
    },
    {
      label: "Error 以外の例外値は 500",
      error: "non-error-value",
      expectedStatus: 500,
    },
  ])("例外種別ごとのステータス解決: $label", ({ error, expectedStatus }) => {
    expect(resolveApiErrorStatus(error)).toBe(expectedStatus);
  });

  it("500 エラー時に stack を含む構造化ログを記録し、統一 JSON エラーを返すこと", async () => {
    const logger = { error: vi.fn() };
    const response = toApiErrorResponse(new Error("DB down"), logger, "API failed");

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "DB down" });
    expect(logger.error).toHaveBeenCalledWith(
      "API failed",
      expect.objectContaining({
        error: "DB down",
        status: 500,
        stack: expect.any(String),
      }),
    );
  });

  it("4xx エラー時は stack を含めずにログ記録し、Error 以外の例外では既定メッセージを返すこと", async () => {
    const logger = { error: vi.fn() };
    const badRequest = toApiErrorResponse(
      new ApiValidationError("limit は 1 以上 50 以下の整数で指定してください"),
      logger,
      "Validation failed",
    );

    expect(badRequest.status).toBe(400);
    await expect(badRequest.json()).resolves.toEqual({
      error: "limit は 1 以上 50 以下の整数で指定してください",
    });
    expect(logger.error).toHaveBeenCalledWith("Validation failed", {
      error: "limit は 1 以上 50 以下の整数で指定してください",
      status: 400,
    });

    const nonError = toApiErrorResponse("raw-string-error", logger, "Unexpected failure");
    expect(nonError.status).toBe(500);
    await expect(nonError.json()).resolves.toEqual({ error: "不明なエラー" });
  });
});
