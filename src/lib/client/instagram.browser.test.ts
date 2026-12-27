/**
 * @file Instagram クライアント API ラッパーのブラウザテスト（MSW Service Worker 駆動）。
 */
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { fetchHashtagSuggestions, fetchInstagramFeed } from "@/lib/client/instagram";
import { mswWorker } from "../../../test-fakes/msw/browser";

describe("Instagram クライアント API ヘルパー", () => {
  it("fetchInstagramFeed が正常応答時に投稿アイテム一覧を返す", async () => {
    const captured: Array<{ pathWithSearch: string; credentials: RequestCredentials }> = [];
    mswWorker.use(
      http.get("/api/instagram/media", ({ request }) => {
        const url = new URL(request.url);
        captured.push({
          pathWithSearch: `${url.pathname}${url.search}`,
          credentials: request.credentials,
        });
        return HttpResponse.json({
          items: [{ id: "1", media_url: "x", permalink: "p", timestamp: "t" }],
        });
      }),
    );

    const items = await fetchInstagramFeed({ maxCount: 10, sortOrder: "asc" });
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe("1");
    expect(captured).toEqual([
      {
        pathWithSearch: "/api/instagram/media?maxCount=10&sortOrder=asc",
        credentials: "include",
      },
    ]);
  });

  it("fetchInstagramFeed がエラー応答時に例外を送出する", async () => {
    mswWorker.use(
      http.get("/api/instagram/media", () => HttpResponse.text("error message", { status: 500 })),
    );

    await expect(fetchInstagramFeed({ maxCount: 10 })).rejects.toThrow(
      "フィード取得に失敗しました",
    );
  });

  it("fetchHashtagSuggestions が正常応答時にハッシュタグ候補一覧を返す", async () => {
    const captured: Array<{ pathWithSearch: string; credentials: RequestCredentials }> = [];
    mswWorker.use(
      http.get("/api/instagram/hashtags", ({ request }) => {
        const url = new URL(request.url);
        captured.push({
          pathWithSearch: `${url.pathname}${url.search}`,
          credentials: request.credentials,
        });
        return HttpResponse.json({
          hashtags: [
            { tag: "100日チャレンジ", count: 12, lastUsedAt: "2026-10-20T09:00:00.000Z" },
            { tag: "京都カフェ", count: 5, lastUsedAt: "2026-10-18T09:00:00.000Z" },
          ],
          scannedPosts: 50,
        });
      }),
    );

    const suggestions = await fetchHashtagSuggestions(15);
    expect(suggestions).toHaveLength(2);
    expect(suggestions[0]).toEqual({
      tag: "100日チャレンジ",
      count: 12,
      lastUsedAt: "2026-10-20T09:00:00.000Z",
    });
    expect(captured).toEqual([
      {
        pathWithSearch: "/api/instagram/hashtags?limit=15",
        credentials: "include",
      },
    ]);
  });

  it("fetchHashtagSuggestions が引数省略時に limit=20 を使い、空の候補配列を返す", async () => {
    const captured: Array<{ pathWithSearch: string; credentials: RequestCredentials }> = [];
    mswWorker.use(
      http.get("/api/instagram/hashtags", ({ request }) => {
        const url = new URL(request.url);
        captured.push({
          pathWithSearch: `${url.pathname}${url.search}`,
          credentials: request.credentials,
        });
        return HttpResponse.json({ hashtags: [], scannedPosts: 0 });
      }),
    );

    const suggestions = await fetchHashtagSuggestions();
    expect(suggestions).toEqual([]);
    expect(captured).toEqual([
      {
        pathWithSearch: "/api/instagram/hashtags?limit=20",
        credentials: "include",
      },
    ]);
  });

  it("fetchHashtagSuggestions が契約違反レスポンス（hashtags 欠落）受信時に Zod 検証エラーを送出する", async () => {
    mswWorker.use(
      http.get("/api/instagram/hashtags", () => HttpResponse.json({ scannedPosts: 0 })),
    );

    await expect(fetchHashtagSuggestions()).rejects.toThrow(
      "ハッシュタグ候補の取得に失敗しました: レスポンス形式が不正です",
    );
  });

  it("fetchInstagramFeed が契約違反レスポンス（items 欠落）受信時に Zod 検証エラーを送出する", async () => {
    mswWorker.use(http.get("/api/instagram/media", () => HttpResponse.json({ data: [] })));

    await expect(fetchInstagramFeed({ maxCount: 10 })).rejects.toThrow(
      "フィード取得に失敗しました: レスポンス形式が不正です",
    );
  });

  it.each([
    {
      label: "BffErrorResponse JSON (502)",
      status: 502,
      text: JSON.stringify({ error: "Upstream unavailable" }),
      expected: "ハッシュタグ候補の取得に失敗しました: 502 - Upstream unavailable",
    },
    {
      label: "非 JSON エラー本文 (502)",
      status: 502,
      text: "Bad Gateway",
      expected: "ハッシュタグ候補の取得に失敗しました: 502 - Bad Gateway",
    },
    {
      label: "error フィールド欠落 JSON (500)",
      status: 500,
      text: JSON.stringify({ detail: "unexpected" }),
      expected: 'ハッシュタグ候補の取得に失敗しました: 500 - {"detail":"unexpected"}',
    },
  ])(
    "fetchHashtagSuggestions が $label のエラー応答時にステータスと詳細を含む例外を送出する",
    async ({ status, text, expected }) => {
      mswWorker.use(http.get("/api/instagram/hashtags", () => HttpResponse.text(text, { status })));

      await expect(fetchHashtagSuggestions()).rejects.toThrow(expected);
    },
  );
});
