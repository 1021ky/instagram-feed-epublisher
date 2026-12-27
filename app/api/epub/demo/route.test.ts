/**
 * @file デモ用EPUB生成APIルートの結合テスト。
 */
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { readEpubEntries } from "@/__fixtures__/epub-zip";
import { assertValidOpenApiSchema } from "../../../../scripts/openapi-contract.mjs";
import { buildBffOpenApiDocument } from "../../../../scripts/openapi/bff-document";
import { mswServer } from "../../../../test-fakes/msw/server";

vi.mock("@/lib/epub/index.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/epub/index.server")>();
  return {
    ...actual,
    generateDemoEpub: vi.fn(actual.generateDemoEpub),
  };
});

import { generateDemoEpub } from "@/lib/epub/index.server";
import { POST } from "./route";

/** BFF OpenAPI 3.1 契約検証に用いるドキュメント */
const bffSpec = buildBffOpenApiDocument();

/**
 * `/api/epub/demo` 向けの JSON POST リクエストを生成するヘルパー。
 */
function createDemoPostRequest(body: unknown): Request {
  return new Request("http://localhost/api/epub/demo", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("デモ用 EPUB 生成 API (POST /api/epub/demo)", () => {
  it("coverTheme・sortOrder・selectedMediaIds が指定された場合、サーバー側正本から指定投稿を指定順で EPUB 生成する", async () => {
    const response = await POST(
      createDemoPostRequest({
        filter: { maxCount: 10 },
        selectedMediaIds: ["demo-001", "demo-002"],
        metadata: {
          title: "Demo Book",
          author: "@demo",
          contact: "demo@example.com",
          instagramUrl: "https://instagram.com/demo",
        },
        coverTheme: "purple",
        sortOrder: "asc",
        chapterTitleTemplate: "Day {N}: {YYYY/MM/DD}",
        timeZone: "Asia/Tokyo",
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/epub+zip");
    expect(response.headers.get("Content-Disposition")).toBe(
      "attachment; filename=instagram-feed-demo.epub",
    );
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    const opf = entries.get("OEBPS/content.opf")?.toString("utf8") ?? "";
    expect(opf).toContain("Demo Book");
    expect(entries.has("OEBPS/demo-001-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/demo-001-caption-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/demo-002-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/demo-002-caption-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/demo-003-photo-1.xhtml")).toBe(false);
    expect(opf.indexOf("demo-001-photo-1.xhtml")).toBeLessThan(
      opf.indexOf("demo-002-photo-1.xhtml"),
    );
    const toc = entries.get("OEBPS/toc.xhtml")?.toString("utf8") ?? "";
    expect(toc).toContain("Day 1:");
  });

  it("トップレベル未指定時は metadata.coverTheme および filter.sortOrder からフォールバックする", async () => {
    const response = await POST(
      createDemoPostRequest({
        filter: { maxCount: 10, sortOrder: "asc" },
        selectedMediaIds: ["demo-001", "demo-002"],
        metadata: {
          title: "Demo Book",
          author: "@demo",
          contact: "demo@example.com",
          instagramUrl: "https://instagram.com/demo",
          coverTheme: "ivory",
        },
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    const opf = entries.get("OEBPS/content.opf")?.toString("utf8") ?? "";
    expect(opf.indexOf("demo-001-photo-1.xhtml")).toBeLessThan(
      opf.indexOf("demo-002-photo-1.xhtml"),
    );
  });

  it("未指定時はデフォルトテーマと降順（desc）で EPUB を生成する", async () => {
    const response = await POST(
      createDemoPostRequest({
        filter: { maxCount: 10 },
        selectedMediaIds: ["demo-001", "demo-002"],
        metadata: {
          title: "Demo Book",
          author: "@demo",
          contact: "demo@example.com",
          instagramUrl: "https://instagram.com/demo",
        },
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    const opf = entries.get("OEBPS/content.opf")?.toString("utf8") ?? "";
    expect(opf.indexOf("demo-002-photo-1.xhtml")).toBeLessThan(
      opf.indexOf("demo-001-photo-1.xhtml"),
    );
  });

  it("selectedMediaIds 未指定時はフィルター条件に従ってサンプルデータ全体から収録する", async () => {
    const response = await POST(
      createDemoPostRequest({
        filter: { maxCount: 2 },
        metadata: {
          title: "Demo Book",
          author: "@demo",
          contact: "demo@example.com",
          instagramUrl: "https://instagram.com/demo",
        },
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    expect(entries.has("OEBPS/demo-001-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/demo-002-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/demo-003-photo-1.xhtml")).toBe(false);
  });

  it("excludedMediaIds 指定時は該当するデモ投稿を除外して EPUB を生成する", async () => {
    const response = await POST(
      createDemoPostRequest({
        filter: { maxCount: 3 },
        excludedMediaIds: ["demo-002"],
        metadata: {
          title: "Demo Book",
          author: "@demo",
        },
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    expect(entries.has("OEBPS/demo-001-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/demo-002-photo-1.xhtml")).toBe(false);
    expect(entries.has("OEBPS/demo-003-photo-1.xhtml")).toBe(true);
  });

  it("クライアントから余剰な items フィールドが送信されても無視し、サーバー側正本のみを使用する", async () => {
    const evilRequests: string[] = [];
    mswServer.use(
      http.get("https://evil.example.com/*", ({ request }) => {
        evilRequests.push(request.url);
        return HttpResponse.error();
      }),
    );

    const response = await POST(
      createDemoPostRequest({
        filter: { maxCount: 1 },
        selectedMediaIds: ["demo-001"],
        items: [
          {
            id: "demo-001",
            permalink: "https://evil.example.com/p/fake",
            timestamp: "2026-10-01T00:00:00.000Z",
            media_url: "https://evil.example.com/ssrf.jpg",
          },
        ],
        metadata: { title: "Demo Book" },
      }),
    );

    expect(response.status).toBe(200);
    expect(evilRequests).toEqual([]);

    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    const captionHtml = entries.get("OEBPS/demo-001-caption-1.xhtml")?.toString("utf8") ?? "";
    expect(captionHtml).not.toContain("evil.example.com");
    expect(captionHtml).toContain("https://www.instagram.com/p/demo001/");
  });

  it.each([
    {
      label: "不正な coverTheme",
      body: {
        filter: { maxCount: 10 },
        metadata: { title: "Demo Book" },
        coverTheme: "orange",
      },
      expectedError: "coverTheme の値が不正です",
    },
    {
      label: "selectedMediaIds と excludedMediaIds の同時指定",
      body: {
        filter: { maxCount: 10 },
        metadata: { title: "Demo Book" },
        selectedMediaIds: ["demo-001"],
        excludedMediaIds: ["demo-002"],
      },
      expectedError: "selectedMediaIds と excludedMediaIds を同時に指定することはできません",
    },
    {
      label: "metadata.title が空文字",
      body: {
        filter: { maxCount: 10 },
        metadata: { title: "" },
      },
      expectedError: "書籍タイトルを入力してください",
    },
    {
      label: "存在しないデモ投稿 ID の指定による対象 0 件",
      body: {
        filter: { maxCount: 10 },
        selectedMediaIds: ["unknown-demo-id"],
        metadata: { title: "Demo Book" },
      },
      expectedError: "投稿が見つかりません。フィルター条件を確認してください。",
    },
  ])(
    "バリデーションエラー・対象 0 件 ($label) では HTTP 400 と BffErrorResponse を返す",
    async ({ body, expectedError }) => {
      const response = await POST(createDemoPostRequest(body));

      expect(response.status).toBe(400);
      const badRequestBody = await response.json();
      assertValidOpenApiSchema(bffSpec, "BffErrorResponse", badRequestBody);
      expect(badRequestBody).toEqual({ error: expectedError });
    },
  );

  it("不正な JSON 文字列のリクエストでは HTTP 400 と BffErrorResponse を返す", async () => {
    const response = await POST(createDemoPostRequest("{invalid-json"));

    expect(response.status).toBe(400);
    assertValidOpenApiSchema(bffSpec, "BffErrorResponse", await response.json());
  });

  it("画像取得などの予期せぬエラーでは HTTP 500 と BffErrorResponse を返す", async () => {
    vi.mocked(generateDemoEpub).mockRejectedValueOnce(new Error("Demo fetch failed"));

    const response = await POST(
      createDemoPostRequest({
        filter: { maxCount: 1 },
        selectedMediaIds: ["demo-001"],
        metadata: { title: "Demo Book" },
      }),
    );

    expect(response.status).toBe(500);
    const errorBody = await response.json();
    assertValidOpenApiSchema(bffSpec, "BffErrorResponse", errorBody);
    expect(errorBody).toEqual({ error: "Demo fetch failed" });
  });
});
