import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  extractApiErrorDetail,
  formatApiErrorMessage,
  parseValidatedJsonResponse,
} from "@/lib/client/api-client";

describe("BFF クライアント共通ヘルパー (api-client)", () => {
  it.each([
    {
      label: "BffErrorResponse JSON",
      body: JSON.stringify({ error: "Upstream unavailable" }),
      expected: "Upstream unavailable",
    },
    {
      label: "非 JSON プレーンテキスト",
      body: "Bad Gateway",
      expected: "Bad Gateway",
    },
    {
      label: "error キー欠落 JSON",
      body: JSON.stringify({ detail: "unexpected" }),
      expected: '{"detail":"unexpected"}',
    },
    {
      label: "空の error 文字列を含む JSON",
      body: JSON.stringify({ error: "" }),
      expected: '{"error":""}',
    },
  ])("extractApiErrorDetail が $label から適切に詳細を抽出すること", async ({ body, expected }) => {
    const response = { text: async () => body } as Response;
    await expect(extractApiErrorDetail(response)).resolves.toBe(expected);
  });

  it("formatApiErrorMessage が統一形式でエラーメッセージを構築すること", () => {
    expect(formatApiErrorMessage("フィード取得に失敗しました", 502, "Upstream unavailable")).toBe(
      "フィード取得に失敗しました: 502 - Upstream unavailable",
    );
  });

  it("parseValidatedJsonResponse がスキーマ適合 JSON を返し、違反 JSON を拒否すること", async () => {
    const sampleSchema = z.object({ ok: z.literal(true) });
    const validResponse = { json: async () => ({ ok: true }) } as Response;
    await expect(
      parseValidatedJsonResponse(validResponse, sampleSchema, "処理に失敗しました"),
    ).resolves.toEqual({ ok: true });

    const invalidResponse = { json: async () => ({ ok: false }) } as Response;
    await expect(
      parseValidatedJsonResponse(invalidResponse, sampleSchema, "処理に失敗しました"),
    ).rejects.toThrow("処理に失敗しました: レスポンス形式が不正です");
  });
});
