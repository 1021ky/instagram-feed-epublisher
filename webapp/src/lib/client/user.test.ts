import { afterEach, describe, expect, it, vi } from "vitest";
import { requestAccountDeletion } from "@/lib/client/user";

/** テスト実行後にグローバル fetch を復元するための退避参照 */
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("退会クライアント API ラッパー (requestAccountDeletion)", () => {
  it("正常応答時に Zod 検証済みの { ok: true } を返すこと", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as Response);
    globalThis.fetch = fetchMock;

    await expect(requestAccountDeletion()).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/user/delete",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
      }),
    );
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
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => body,
    } as Response);

    await expect(requestAccountDeletion()).rejects.toThrow(expected);
  });

  it("契約違反レスポンス受信時に Zod ランタイム検証エラーを送出すること", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: false }),
    } as Response);

    await expect(requestAccountDeletion()).rejects.toThrow(
      "退会処理に失敗しました: レスポンス形式が不正です",
    );
  });
});
