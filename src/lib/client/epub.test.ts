/**
 * @file EPUB クライアント API ラッパーの単体テスト。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { type EpubRequestBody, requestEpub } from "@/lib/client/epub";

/** テスト実行後にグローバル fetch を復元するための退避参照 */
const originalFetch = globalThis.fetch;

/** EPUB 生成クライアント呼び出しで共通利用するリクエストボディフィクスチャ */
const baseRequestBody: EpubRequestBody = {
  filter: { maxCount: 5 },
  metadata: {
    title: "My Book",
    subtitle: "Sub",
    author: "@author",
    contact: "author@example.com",
    instagramUrl: "https://instagram.com/author",
    coverTheme: "ivory",
  },
  coverTheme: "ivory",
  sortOrder: "asc",
  selectedMediaIds: ["post-1", "post-2"],
};

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("EPUB クライアント API ラッパー (requestEpub)", () => {
  it.each([
    {
      label: "オプション省略時（通常モード）",
      options: undefined,
      expectedUrl: "/api/epub",
    },
    {
      label: "demoMode: false 指定時（通常モード）",
      options: { demoMode: false },
      expectedUrl: "/api/epub",
    },
    {
      label: "demoMode: true 指定時（デモモード）",
      options: { demoMode: true },
      expectedUrl: "/api/epub/demo",
    },
  ])(
    "$label に $expectedUrl へ送信し、demoMode をボディへ混入させずに EPUB の Blob を返すこと",
    async ({ options, expectedUrl }) => {
      const blob = new Blob(["epub-binary"], { type: "application/epub+zip" });
      const response = {
        ok: true,
        status: 200,
        blob: async () => blob,
        headers: new Headers({ "content-type": "application/epub+zip" }),
      } as unknown as Response;
      const fetchMock = vi.fn().mockResolvedValue(response);
      globalThis.fetch = fetchMock;

      const result = await requestEpub(baseRequestBody, options);

      expect(result).toBe(blob);
      expect(fetchMock).toHaveBeenCalledWith(
        expectedUrl,
        expect.objectContaining({
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify(baseRequestBody),
        }),
      );

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      const parsedBody = JSON.parse(typeof init.body === "string" ? init.body : "") as Record<
        string,
        unknown
      >;
      expect("demoMode" in parsedBody).toBe(false);
      expect("items" in parsedBody).toBe(false);
    },
  );

  it.each([
    {
      label: "BffErrorResponse JSON のエラー応答 (400)",
      status: 400,
      text: JSON.stringify({ error: "書籍タイトルを入力してください" }),
      expectedMessage: "EPUB生成に失敗しました: 400 - 書籍タイトルを入力してください",
    },
    {
      label: "非 JSON テキストのエラー応答 (500)",
      status: 500,
      text: "Internal Server Error",
      expectedMessage: "EPUB生成に失敗しました: 500 - Internal Server Error",
    },
  ])(
    "$label 時にステータスと詳細を含む例外を送出すること",
    async ({ status, text, expectedMessage }) => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status,
        text: async () => text,
      });

      await expect(requestEpub(baseRequestBody)).rejects.toThrow(expectedMessage);
    },
  );
});
