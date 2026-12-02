/**
 * @file デモ用EPUB生成APIルートの結合テスト。
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readEpubEntries } from "@/__fixtures__/epub-zip";
import { sampleDemoFeedData } from "@/lib/demo/sampleData";
import { assertValidOpenApiSchema } from "../../../../scripts/openapi-contract.mjs";
import { buildBffOpenApiDocument } from "../../../../scripts/openapi/bff-document";
import { POST } from "./route";

/** BFF OpenAPI 3.1 契約検証に用いるドキュメント */
const bffSpec = buildBffOpenApiDocument();

/** 元の fetch 実装（テスト後に確実に復元する） */
const originalFetch = globalThis.fetch;

describe("デモ用 EPUB 生成 API (POST /api/epub/demo)", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("coverTheme と sortOrder が指定された場合、指定順でEPUBを生成する", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub/demo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 10 },
          items: sampleDemoFeedData.posts.slice(0, 2),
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
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/epub+zip");
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    const opf = entries.get("OEBPS/content.opf")?.toString("utf8") ?? "";
    expect(opf).toContain("Demo Book");
    expect(opf.indexOf("demo-001.xhtml")).toBeLessThan(opf.indexOf("demo-002.xhtml"));
    const toc = entries.get("OEBPS/toc.xhtml")?.toString("utf8") ?? "";
    expect(toc).toContain("Day 1:");
  });

  it("トップレベル未指定時は metadata.coverTheme および filter.sortOrder からフォールバックする", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub/demo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 10, sortOrder: "desc" },
          items: sampleDemoFeedData.posts.slice(0, 2),
          metadata: {
            title: "Demo Book",
            author: "@demo",
            contact: "demo@example.com",
            instagramUrl: "https://instagram.com/demo",
            coverTheme: "ivory",
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    const opf = entries.get("OEBPS/content.opf")?.toString("utf8") ?? "";
    expect(opf.indexOf("demo-002.xhtml")).toBeLessThan(opf.indexOf("demo-001.xhtml"));
  });

  it("未指定時はデフォルトテーマと降順（desc）でEPUBを生成する", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub/demo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 10 },
          items: sampleDemoFeedData.posts.slice(0, 2),
          metadata: {
            title: "Demo Book",
            author: "@demo",
            contact: "demo@example.com",
            instagramUrl: "https://instagram.com/demo",
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    const opf = entries.get("OEBPS/content.opf")?.toString("utf8") ?? "";
    expect(opf.indexOf("demo-002.xhtml")).toBeLessThan(opf.indexOf("demo-001.xhtml"));
  });

  it("itemsが未送信の場合はサンプルデータ全体にフォールバックして処理される", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub/demo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 2 },
          metadata: {
            title: "Demo Book",
            author: "@demo",
            contact: "demo@example.com",
            instagramUrl: "https://instagram.com/demo",
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    const entries = readEpubEntries(Buffer.from(await response.arrayBuffer()));
    expect(entries.has("OEBPS/demo-001.xhtml")).toBe(true);
    expect(entries.has("OEBPS/demo-002.xhtml")).toBe(true);
  });

  it("許可されていないデモデータが送信された場合は HTTP 400 を返す", async () => {
    const response = await POST(
      new Request("http://localhost/api/epub/demo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 10 },
          items: [
            {
              id: "unknown-demo-id",
              permalink: "https://instagram.com/p/unknown",
              timestamp: "2026-10-01T00:00:00.000Z",
              media_url: "https://example.com/unknown.jpg",
            },
          ],
          metadata: { title: "Demo Book" },
        }),
      }),
    );

    expect(response.status).toBe(400);
    const badRequestBody = await response.json();
    assertValidOpenApiSchema(bffSpec, "BffErrorResponse", badRequestBody);
    expect(badRequestBody).toEqual({ error: "許可されていないデモデータです。" });
  });

  it("画像取得などの予期せぬエラーでは HTTP 500 と BffErrorResponse を返す", async () => {
    globalThis.fetch = vi.fn().mockRejectedValueOnce(new Error("Demo fetch failed"));

    const response = await POST(
      new Request("http://localhost/api/epub/demo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { maxCount: 1 },
          items: sampleDemoFeedData.posts.slice(0, 1),
          metadata: { title: "Demo Book" },
        }),
      }),
    );

    expect(response.status).toBe(500);
    const errorBody = await response.json();
    assertValidOpenApiSchema(bffSpec, "BffErrorResponse", errorBody);
    expect(errorBody).toEqual({ error: "Demo fetch failed" });
  });
});
