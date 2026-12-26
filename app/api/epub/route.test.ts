/**
 * @file EPUB APIルートの結合テスト。
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { http, HttpResponse } from "msw";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readEpubEntries } from "@/__fixtures__/epub-zip";
import type { InstagramMedia } from "@/lib/instagram";
import { mswServer } from "../../../test-fakes/msw/server";

vi.mock("@/lib/auth/session-service", () => ({
  resolveInstagramAccessToken: vi.fn(),
}));

vi.mock("@/lib/instagram/internal/graph-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/instagram/internal/graph-client")>();
  return {
    ...actual,
    fetchGraphMedia: vi.fn(),
  };
});

import { POST } from "./route";
import { assertValidOpenApiSchema } from "../../../scripts/openapi-contract.mjs";
import { buildBffOpenApiDocument } from "../../../scripts/openapi/bff-document";
import { resolveInstagramAccessToken } from "@/lib/auth/session-service";
import { ApiUnauthorizedError } from "@/lib/http";
import { fetchGraphMedia, InstagramGraphApiError } from "@/lib/instagram/internal/graph-client";

/** BFF OpenAPI 3.1 契約検証に用いるドキュメント */
const bffSpec = buildBffOpenApiDocument();

/** テスト用の実サンプル画像パス */
const sampleImagePath = path.resolve(
  process.cwd(),
  "src/__fixtures__/images/feed_img_sample01.png",
);

/** Instagram Graph API の取得結果を模擬する投稿フィクスチャ */
const mockItems: InstagramMedia[] = [
  {
    id: "1",
    caption: "Day 1 #100days",
    media_type: "IMAGE",
    media_url: "https://cdn.example.com/1.jpg",
    permalink: "https://instagram.com/p/1",
    timestamp: "2026-09-01T00:00:00.000Z",
  },
  {
    id: "2",
    caption: "Day 2 #100days",
    media_type: "IMAGE",
    media_url: "https://cdn.example.com/2.jpg",
    permalink: "https://instagram.com/p/2",
    timestamp: "2026-09-02T00:00:00.000Z",
  },
];

/**
 * 外部画像 CDN 応答を模擬する MSW HttpResponse を生成します。
 */
function createImageResponse(imageBytes: Buffer): Response {
  const arrayBuffer = imageBytes.buffer.slice(
    imageBytes.byteOffset,
    imageBytes.byteOffset + imageBytes.byteLength,
  );
  return HttpResponse.arrayBuffer(arrayBuffer, {
    status: 200,
    headers: { "Content-Type": "image/png" },
  });
}

describe("EPUB 生成 API (POST /api/epub)", () => {
  let sampleImageBytes: Buffer;
  let requestedImageUrls: string[];

  beforeAll(async () => {
    sampleImageBytes = await readFile(sampleImagePath);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    requestedImageUrls = [];
    vi.mocked(resolveInstagramAccessToken).mockResolvedValue("token");
    vi.mocked(fetchGraphMedia).mockResolvedValue(mockItems);
    mswServer.use(
      http.get("https://cdn.example.com/*", ({ request }) => {
        requestedImageUrls.push(request.url);
        return createImageResponse(sampleImageBytes);
      }),
    );
  });

  it("従来ペイロードではデフォルト値を補い、選択投稿のみを収録したEPUBを返す", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 10 },
          metadata: {
            title: "My Book",
            author: "Author",
            contact: "contact@example.com",
            instagramUrl: "https://instagram.com/example",
          },
          selectedMediaIds: ["2"],
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/epub+zip");
    expect(response.headers.get("Content-Disposition")).toBe(
      "attachment; filename=instagram-feed.epub",
    );
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    expect(entries.has("OEBPS/2-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/2-caption-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/1-photo-1.xhtml")).toBe(false);
    expect(entries.get("OEBPS/content.opf")?.toString("utf8")).toContain("My Book");
  });

  it("トップレベル未指定時にmetadata.coverThemeおよびfilter.sortOrderからフォールバック解決する", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 10, sortOrder: "asc" },
          metadata: {
            title: "My Book",
            author: "Author",
            contact: "contact@example.com",
            instagramUrl: "https://instagram.com/example",
            coverTheme: "slate",
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    const opf = entries.get("OEBPS/content.opf")?.toString("utf8") ?? "";
    expect(opf.indexOf("1-photo-1.xhtml")).toBeLessThan(opf.indexOf("2-photo-1.xhtml"));
  });

  it("selectedMediaIds未指定時はexcludedMediaIdsで除外できる", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 10 },
          metadata: {
            title: "My Book",
            author: "Author",
            contact: "contact@example.com",
            instagramUrl: "https://instagram.com/example",
          },
          coverTheme: "ivory",
          sortOrder: "asc",
          excludedMediaIds: ["1"],
        }),
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    expect(entries.has("OEBPS/2-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/2-caption-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/1-photo-1.xhtml")).toBe(false);
  });

  it.each([
    {
      label: "不正な coverTheme",
      body: {
        filter: { maxCount: 10 },
        metadata: {
          title: "My Book",
          author: "Author",
          contact: "contact@example.com",
          instagramUrl: "https://instagram.com/example",
        },
        coverTheme: "orange",
      },
      expectedError: "coverTheme の値が不正です",
    },
    {
      label: "selectedMediaIds と excludedMediaIds の同時指定",
      body: {
        filter: { maxCount: 10 },
        metadata: {
          title: "My Book",
          author: "Author",
          contact: "contact@example.com",
          instagramUrl: "https://instagram.com/example",
        },
        selectedMediaIds: ["1"],
        excludedMediaIds: ["2"],
      },
      expectedError: "selectedMediaIds と excludedMediaIds を同時に指定することはできません",
    },
    {
      label: "metadata.title が空文字",
      body: {
        filter: { maxCount: 10 },
        metadata: {
          title: "",
          author: "Author",
        },
      },
      expectedError: "書籍タイトルを入力してください",
    },
  ])("バリデーションエラー ($label) では 400 を返す", async ({ body, expectedError }) => {
    const response = await POST(
      new Request("http://localhost/api/epub", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );

    expect(response.status).toBe(400);
    const responseBody = await response.json();
    assertValidOpenApiSchema(bffSpec, "BffErrorResponse", responseBody);
    expect(responseBody).toEqual({ error: expectedError });
    expect(fetchGraphMedia).not.toHaveBeenCalled();
  });

  it("不正な JSON 文字列のリクエストでは 400 を返す", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: "{invalid-json",
      }),
    );

    expect(response.status).toBe(400);
    assertValidOpenApiSchema(bffSpec, "BffErrorResponse", await response.json());
    expect(fetchGraphMedia).not.toHaveBeenCalled();
  });

  it("nullや空配列の選択リストは未指定として全投稿を収録する", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 10 },
          metadata: {
            title: "My Book",
            author: "Author",
            contact: "contact@example.com",
            instagramUrl: "https://instagram.com/example",
          },
          selectedMediaIds: null,
          excludedMediaIds: [],
        }),
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    expect(entries.has("OEBPS/1-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/2-photo-1.xhtml")).toBe(true);
  });

  it("fetchGraphMediaにフィルタ条件（期間・ハッシュタグ・件数）を引き渡す", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: {
            hashtag: "100days",
            startDate: "2026-09-01",
            endDate: "2026-10-20",
            maxCount: 200,
          },
          metadata: {
            title: "My Book",
            author: "Author",
            contact: "contact@example.com",
            instagramUrl: "https://instagram.com/example",
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(fetchGraphMedia).toHaveBeenCalledWith("token", {
      filter: {
        hashtag: "100days",
        startDate: "2026-09-01",
        endDate: "2026-10-20",
        maxCount: 200,
      },
    });
  });

  it("selectedCarouselChildrenを指定した場合に選択スライドのみ連番チャプターとして収録される", async () => {
    vi.mocked(fetchGraphMedia).mockResolvedValueOnce([
      {
        id: "1",
        caption: "Carousel #100days",
        media_type: "CAROUSEL_ALBUM",
        media_url: "https://cdn.example.com/c1.jpg",
        permalink: "https://instagram.com/p/1",
        timestamp: "2026-09-01T00:00:00.000Z",
        children: {
          data: [
            { id: "child-1", media_type: "IMAGE", media_url: "https://cdn.example.com/c1.jpg" },
            { id: "child-2", media_type: "IMAGE", media_url: "https://cdn.example.com/c2.jpg" },
            { id: "child-3", media_type: "IMAGE", media_url: "https://cdn.example.com/c3.jpg" },
          ],
        },
      },
    ]);

    const response = await POST(
      new Request("http://localhost/api/epub", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 10 },
          metadata: {
            title: "My Book",
            author: "Author",
            contact: "contact@example.com",
            instagramUrl: "https://instagram.com/example",
          },
          selectedMediaIds: ["1"],
          selectedCarouselChildren: {
            "1": ["child-1", "child-3"],
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    expect(entries.has("OEBPS/1-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/1-photo-2.xhtml")).toBe(true);
    expect(entries.has("OEBPS/1-caption-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/1-photo-3.xhtml")).toBe(false);
    expect(requestedImageUrls).toContain("https://cdn.example.com/c1.jpg");
    expect(requestedImageUrls).toContain("https://cdn.example.com/c3.jpg");
    expect(requestedImageUrls).not.toContain("https://cdn.example.com/c2.jpg");
  });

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
    "認証エラー ($label) 時は HTTP 401 と BffErrorResponse を返す",
    async ({ error, expectedError }) => {
      vi.mocked(resolveInstagramAccessToken).mockRejectedValueOnce(error);

      const response = await POST(
        new Request("http://localhost/api/epub", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filter: { maxCount: 10 },
            metadata: { title: "My Book" },
          }),
        }),
      );

      expect(response.status).toBe(401);
      const body = await response.json();
      assertValidOpenApiSchema(bffSpec, "BffErrorResponse", body);
      expect(body).toEqual({ error: expectedError });
    },
  );

  it.each([
    { label: "認証失効 (auth)", kind: "auth" as const, upstreamStatus: 400, expectedStatus: 401 },
    {
      label: "レート制限 (rate_limit)",
      kind: "rate_limit" as const,
      upstreamStatus: 429,
      expectedStatus: 429,
    },
    {
      label: "上流障害 (upstream)",
      kind: "upstream" as const,
      upstreamStatus: 502,
      expectedStatus: 502,
    },
    {
      label: "タイムアウト (timeout)",
      kind: "timeout" as const,
      upstreamStatus: 504,
      expectedStatus: 504,
    },
  ])(
    "InstagramGraphApiError ($label) 発生時に推奨 HTTP ステータス $expectedStatus を返す",
    async ({ kind, upstreamStatus, expectedStatus }) => {
      vi.mocked(fetchGraphMedia).mockRejectedValueOnce(
        new InstagramGraphApiError({
          message: `Graph failure: ${kind}`,
          status: upstreamStatus,
          kind,
        }),
      );

      const response = await POST(
        new Request("http://localhost/api/epub", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filter: { maxCount: 10 },
            metadata: { title: "My Book" },
          }),
        }),
      );

      expect(response.status).toBe(expectedStatus);
      const body = await response.json();
      assertValidOpenApiSchema(bffSpec, "BffErrorResponse", body);
      expect(body).toEqual({ error: `Graph failure: ${kind}` });
    },
  );

  it("画像取得などの予期せぬエラーでは HTTP 500 と BffErrorResponse を返す", async () => {
    mswServer.use(http.get("https://cdn.example.com/*", () => HttpResponse.error()));

    const response = await POST(
      new Request("http://localhost/api/epub", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filter: { maxCount: 10 },
          metadata: { title: "My Book" },
        }),
      }),
    );

    expect(response.status).toBe(500);
    const body = await response.json();
    assertValidOpenApiSchema(bffSpec, "BffErrorResponse", body);
    expect(body).toEqual({ error: expect.any(String) });
  });
});
