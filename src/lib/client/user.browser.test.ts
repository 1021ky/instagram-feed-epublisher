/**
 * @file 退会クライアント API ラッパーのブラウザテスト（MSW Service Worker 駆動）。
 */
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { requestAccountDeletion } from "@/lib/client/user";
import { mswWorker } from "../../../test-fakes/msw/browser";

describe("退会クライアント API ラッパー (requestAccountDeletion)", () => {
  it("正常応答時に Zod 検証済みの { ok: true } を返すこと", async () => {
    const captured: Array<{ pathname: string; method: string; credentials: RequestCredentials }> =
      [];
    mswWorker.use(
      http.post("/api/user/delete", ({ request }) => {
        captured.push({
          pathname: new URL(request.url).pathname,
          method: request.method,
          credentials: request.credentials,
        });
        return HttpResponse.json({ ok: true });
      }),
    );

    await expect(requestAccountDeletion()).resolves.toEqual({ ok: true });
    expect(captured).toHaveLength(1);
    expect(captured[0].pathname).toBe("/api/user/delete");
    expect(captured[0].method).toBe("POST");
    expect(captured[0].credentials).toBe("include");
  });

  it.each([
    {
      label: "BffErrorResponse JSON",
      body: JSON.stringify({ error: "セッション破棄に失敗しました" }),
      expected: "セッション破棄に失敗しました",
    },
    {
      label: "空ボディ時は既定エラー文言へフォールバック",
      body: "",
      expected: "退会処理に失敗しました",
    },
  ])("エラー応答 ($label) 時に例外を送出すること", async ({ body, expected }) => {
    mswWorker.use(http.post("/api/user/delete", () => HttpResponse.text(body, { status: 500 })));

    await expect(requestAccountDeletion()).rejects.toThrow(expected);
  });

  it("契約違反レスポンス受信時に Zod ランタイム検証エラーを送出すること", async () => {
    mswWorker.use(http.post("/api/user/delete", () => HttpResponse.json({ ok: false })));

    await expect(requestAccountDeletion()).rejects.toThrow(
      "退会処理に失敗しました: レスポンス形式が不正です",
    );
  });
});
