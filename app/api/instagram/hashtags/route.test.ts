import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertValidOpenApiSchema } from "../../../../scripts/openapi-contract.mjs";
import { buildBffOpenApiDocument } from "../../../../scripts/openapi/bff-document";
import { createMockInstagramHandler } from "../../../../scripts/mock-instagram-server.mjs";
import { ApiUnauthorizedError } from "@/lib/http";
import type { HashtagSuggestion } from "@/lib/instagram";

vi.mock("@/lib/auth/session-service", () => ({
  resolveInstagramAccessToken: vi.fn(),
}));

vi.mock("@/lib/instagram/internal/graph-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/instagram/internal/graph-client")>();
  return {
    ...actual,
    fetchGraphMedia: vi.fn(actual.fetchGraphMedia),
  };
});

import { GET } from "./route";
import { resolveInstagramAccessToken } from "@/lib/auth/session-service";
import { fetchGraphMedia, InstagramGraphApiError } from "@/lib/instagram/internal/graph-client";

/** テスト実行後にグローバル fetch を復元するための退避参照 */
const originalFetch = globalThis.fetch;
/** BFF OpenAPI 3.1 契約検証に用いるドキュメント */
const bffSpec = buildBffOpenApiDocument();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveInstagramAccessToken).mockResolvedValue("mock-instagram-access-token");
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("ハッシュタグ候補取得 API の結合・OpenAPI 契約テスト (GET /api/instagram/hashtags)", () => {
  it("直近投稿を Meta Graph API（OpenAPI モックハンドラ）から取得・集計し、BFF OpenAPI スキーマ準拠のレスポンスを返すこと", async () => {
    const mockUpstream = createMockInstagramHandler({
      baseDate: new Date(),
    });
    globalThis.fetch = vi.fn().mockImplementation((input: string | URL | Request) => {
      const req = input instanceof Request ? input : new Request(String(input));
      return mockUpstream(req);
    });

    const response = await GET(new Request("http://localhost:3100/api/instagram/hashtags"));
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      hashtags: HashtagSuggestion[];
      scannedPosts: number;
    };

    assertValidOpenApiSchema(bffSpec, "HashtagSuggestionsResponse", body);

    expect(body.scannedPosts).toBe(8);
    expect(body.hashtags.map((h) => ({ tag: h.tag, count: h.count }))).toEqual([
      { tag: "100日チャレンジ", count: 4 },
      { tag: "京都カフェ", count: 3 },
      { tag: "朝活", count: 2 },
      { tag: "読書記録", count: 2 },
      { tag: "写真好きな人と繋がりたい", count: 1 },
      { tag: "travel", count: 1 },
    ]);
  });

  it("ハッシュタグ集計用フィールド (HASHTAG_SCAN_FIELDS) とスキャン上限 (HASHTAG_SCAN_MAX_POSTS) を指定して fetchGraphMedia を呼び出すこと", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: [] }),
    } as Response);

    await GET(new Request("http://localhost:3100/api/instagram/hashtags"));

    expect(fetchGraphMedia).toHaveBeenCalledWith(
      "mock-instagram-access-token",
      expect.objectContaining({
        maxScanItems: 100,
        pageLimit: 100,
        fields: "id,caption,timestamp",
        filter: { maxCount: 100 },
      }),
    );
  });

  it.each([
    { label: "未指定 -> 既定20件", query: "", expectedCount: 20 },
    { label: "最小値 (1件)", query: "?limit=1", expectedCount: 1 },
    { label: "指定件数 (3件)", query: "?limit=3", expectedCount: 3 },
    { label: "最大値 (50件)", query: "?limit=50", expectedCount: 50 },
  ])("有効な limit クエリパラメータの境界値検証: $label", async ({ query, expectedCount }) => {
    const manyCaptions = Array.from({ length: 60 }, (_, idx) => ({
      id: `post-${idx + 1}`,
      caption: `#tag_${String(idx + 1).padStart(2, "0")}`,
      media_url: `https://example.com/${idx + 1}.jpg`,
      permalink: `https://www.instagram.com/p/post${idx + 1}/`,
      timestamp: new Date(Date.now() - idx * 60_000).toISOString(),
    }));

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: manyCaptions }),
    } as Response);

    const res = await GET(new Request(`http://localhost:3100/api/instagram/hashtags${query}`));
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      hashtags: HashtagSuggestion[];
      scannedPosts: number;
    };
    assertValidOpenApiSchema(bffSpec, "HashtagSuggestionsResponse", body);
    expect(body.hashtags).toHaveLength(expectedCount);
  });

  it.each([
    { label: "上限超過 (999)", query: "?limit=999" },
    { label: "不正文字列 (invalid)", query: "?limit=invalid" },
    { label: "小数 (4.9)", query: "?limit=4.9" },
    { label: "負数 (-5)", query: "?limit=-5" },
    { label: "ゼロ (0)", query: "?limit=0" },
  ])(
    "不正な limit クエリパラメータ ($label) の場合は HTTP 400 と BffErrorResponse を返すこと",
    async ({ query }) => {
      const fetchMock = vi.fn();
      globalThis.fetch = fetchMock;

      const res = await GET(new Request(`http://localhost:3100/api/instagram/hashtags${query}`));
      expect(res.status).toBe(400);

      const body = await res.json();
      assertValidOpenApiSchema(bffSpec, "BffErrorResponse", body);
      expect(body).toEqual({
        error: "limit は 1 以上 50 以下の整数で指定してください",
      });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      label: "未ログイン (ApiUnauthorizedError)",
      error: new ApiUnauthorizedError("未ログインです"),
      expectedError: "未ログインです",
    },
    {
      label: "アクセストークン欠落 (ApiUnauthorizedError)",
      error: new ApiUnauthorizedError("Instagram access token not found in session"),
      expectedError: "Instagram access token not found in session",
    },
  ])(
    "認証エラー ($label) 時は HTTP 401 と OpenAPI BffErrorResponse 準拠のエラーを返すこと",
    async ({ error, expectedError }) => {
      vi.mocked(resolveInstagramAccessToken).mockRejectedValueOnce(error);

      const response = await GET(new Request("http://localhost:3100/api/instagram/hashtags"));
      expect(response.status).toBe(401);

      const body = await response.json();
      assertValidOpenApiSchema(bffSpec, "BffErrorResponse", body);
      expect(body).toEqual({ error: expectedError });
    },
  );

  it("Meta Graph API がトークン失効 (190) を返した場合、HTTP 401 を伝播すること", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      text: async () =>
        JSON.stringify({
          error: {
            message: "Invalid OAuth access token.",
            code: 190,
            is_transient: false,
            fbtrace_id: "trace-hashtag-auth",
          },
        }),
    } as Response);

    const response = await GET(new Request("http://localhost:3100/api/instagram/hashtags"));
    expect(response.status).toBe(401);

    const body = await response.json();
    assertValidOpenApiSchema(bffSpec, "BffErrorResponse", body);
  });

  it.each([
    {
      label: "レート制限 (rate_limit)",
      kind: "rate_limit" as const,
      upstreamStatus: 429,
      expectedHttpStatus: 429,
    },
    {
      label: "上流一時障害 (upstream)",
      kind: "upstream" as const,
      upstreamStatus: 502,
      expectedHttpStatus: 502,
    },
    {
      label: "タイムアウト (timeout)",
      kind: "timeout" as const,
      upstreamStatus: 504,
      expectedHttpStatus: 504,
    },
    {
      label: "不正リクエスト (bad_request)",
      kind: "bad_request" as const,
      upstreamStatus: 400,
      expectedHttpStatus: 400,
    },
  ])(
    "InstagramGraphApiError ($label) 発生時に recommendedHttpStatus ($expectedHttpStatus) を伝播すること",
    async ({ kind, upstreamStatus, expectedHttpStatus }) => {
      vi.mocked(fetchGraphMedia).mockRejectedValueOnce(
        new InstagramGraphApiError({
          message: `Graph failure: ${kind}`,
          status: upstreamStatus,
          kind,
        }),
      );

      const response = await GET(new Request("http://localhost:3100/api/instagram/hashtags"));
      expect(response.status).toBe(expectedHttpStatus);

      const body = await response.json();
      assertValidOpenApiSchema(bffSpec, "BffErrorResponse", body);
      expect(body).toEqual({ error: `Graph failure: ${kind}` });
    },
  );

  it.each([
    {
      label: "予期せぬ Error 例外",
      error: new Error("Unexpected internal failure"),
      expectedError: "Unexpected internal failure",
    },
    {
      label: "Error インスタンス以外の例外",
      error: "non-error-value",
      expectedError: "不明なエラー",
    },
  ])(
    "$label がスローされた場合、HTTP 500 と BffErrorResponse を返すこと",
    async ({ error, expectedError }) => {
      vi.mocked(resolveInstagramAccessToken).mockRejectedValueOnce(error);

      const response = await GET(new Request("http://localhost:3100/api/instagram/hashtags"));
      expect(response.status).toBe(500);

      const body = await response.json();
      assertValidOpenApiSchema(bffSpec, "BffErrorResponse", body);
      expect(body).toEqual({ error: expectedError });
    },
  );
});
