/**
 * @file EPUB クライアント API ラッパーのブラウザテスト（MSW Service Worker 駆動）。
 */
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { type EpubRequestBody, requestEpub } from "@/lib/client/epub";
import { mswWorker } from "../../../test-fakes/msw/browser";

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
      const captured: Array<{
        pathname: string;
        method: string;
        contentType: string | null;
        body: Record<string, unknown>;
      }> = [];

      mswWorker.use(
        http.post(expectedUrl, async ({ request }) => {
          captured.push({
            pathname: new URL(request.url).pathname,
            method: request.method,
            contentType: request.headers.get("content-type"),
            body: (await request.json()) as Record<string, unknown>,
          });
          return new HttpResponse(new Blob(["epub-binary"], { type: "application/epub+zip" }), {
            status: 200,
            headers: { "content-type": "application/epub+zip" },
          });
        }),
      );

      const result = await requestEpub(baseRequestBody, options);

      expect(result).toBeInstanceOf(Blob);
      expect(result.type).toBe("application/epub+zip");
      await expect(result.text()).resolves.toBe("epub-binary");

      expect(captured).toHaveLength(1);
      expect(captured[0].pathname).toBe(expectedUrl);
      expect(captured[0].method).toBe("POST");
      expect(captured[0].contentType).toBe("application/json");
      expect(captured[0].body).toEqual(baseRequestBody);
      expect("demoMode" in captured[0].body).toBe(false);
      expect("items" in captured[0].body).toBe(false);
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
      mswWorker.use(http.post("/api/epub", () => HttpResponse.text(text, { status })));

      await expect(requestEpub(baseRequestBody)).rejects.toThrow(expectedMessage);
    },
  );
});
