/**
 * @file EPUB 実生成パイプライン（画像最適化・width/height属性・外部style.css統一・表紙軽量化）の結合テスト。
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readEpubEntries } from "@/__fixtures__/epub-zip";
import { sampleDemoFeedData } from "@/lib/demo";
import { fetchMediaBinaries } from "@/lib/instagram/index.server";
import { renderEpubToBuffer } from "./epub-generation-service";

/** 元の fetch 実装をテスト後に復元するための退避参照 */
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("EPUB 実生成出力の結合検証 (renderEpubToBuffer)", () => {
  it("フィクスチャ画像（単体・カルーセル）から生成した EPUB が軽量化され、XHTML に width/height 付与と外部 style.css 統一が反映されていること", async () => {
    const fixture1Path = path.resolve(
      process.cwd(),
      "src/__fixtures__/images/feed_img_sample01.png",
    );
    const fixture2Path = path.resolve(
      process.cwd(),
      "src/__fixtures__/images/feed_img_sample02.png",
    );
    const [fixture1, fixture2] = await Promise.all([
      readFile(fixture1Path),
      readFile(fixture2Path),
    ]);

    const fixtureMap = new Map<string, Buffer>([
      ["https://example.com/sample01.png", fixture1],
      ["https://example.com/sample02.png", fixture2],
    ]);

    globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      const body = fixtureMap.get(url);
      if (!body) {
        return { ok: false, status: 404 } as Response;
      }
      return {
        ok: true,
        arrayBuffer: async () =>
          body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
      } as Response;
    });

    const epubBuffer = await renderEpubToBuffer(
      {
        items: [
          {
            id: "p1",
            caption: "サンプル投稿1",
            media_url: "https://example.com/sample01.png",
            permalink: "https://www.instagram.com/p/sample1/",
            timestamp: "2026-01-01T00:00:00.000Z",
          },
          {
            id: "p2",
            caption: "カルーセル投稿",
            media_type: "CAROUSEL_ALBUM",
            media_url: "https://example.com/sample02.png",
            permalink: "https://www.instagram.com/p/sample2/",
            timestamp: "2026-01-02T00:00:00.000Z",
            children: {
              data: [
                {
                  id: "c1",
                  media_type: "IMAGE",
                  media_url: "https://example.com/sample02.png",
                },
                {
                  id: "c2",
                  media_type: "IMAGE",
                  media_url: "https://example.com/sample01.png",
                },
              ],
            },
          },
        ],
        metadata: {
          title: "結合テスト書籍",
          author: "テスト著者",
          contact: "test@example.com",
          instagramUrl: "https://www.instagram.com/test/",
          language: "ja",
        },
        sortOrder: "asc",
      },
      { tempPrefix: "epub-integration-", fetchMediaBinaries },
    );

    const rawInputTotal = fixture1.length * 2 + fixture2.length;
    // 非圧縮 PNG 合計（約 1.24MB）から大幅に削減されていること
    expect(epubBuffer.length).toBeLessThan(rawInputTotal * 0.4);

    const entries = readEpubEntries(epubBuffer);

    const styleCss = entries.get("OEBPS/style.css")?.toString("utf-8") ?? "";
    expect(styleCss).toContain("max-width: 100%");
    expect(styleCss).toContain(".carousel-page");

    const chapter1 = entries.get("OEBPS/p1.xhtml")?.toString("utf-8") ?? "";
    const chapter2 = entries.get("OEBPS/p2.xhtml")?.toString("utf-8") ?? "";

    expect(chapter1).toContain('<link rel="stylesheet" type="text/css" href="style.css" />');
    expect(chapter1).not.toContain("<style>");
    expect(chapter1).toMatch(/<img\b[^>]*width="602"[^>]*height="603"[^>]*\/>/);

    expect(chapter2).toContain('<link rel="stylesheet" type="text/css" href="style.css" />');
    expect(chapter2).not.toContain("<style>");
    expect(chapter2).toMatch(/<img\b[^>]*width="1176"[^>]*height="1183"[^>]*\/>/);
    expect(chapter2).toMatch(/<img\b[^>]*width="602"[^>]*height="603"[^>]*\/>/);

    const embeddedImages = [...entries.entries()].filter(
      ([name]) => name.startsWith("OEBPS/images/") && !name.endsWith("/"),
    );
    expect(embeddedImages).toHaveLength(3);
    for (const [, imageBuffer] of embeddedImages) {
      const meta = await sharp(imageBuffer).metadata();
      expect(meta.format).toBe("jpeg");
      expect(meta.hasAlpha).toBe(false);
      expect(meta.exif).toBeUndefined();
      expect(meta.width ?? 0).toBeLessThanOrEqual(1200);
      expect(meta.height ?? 0).toBeLessThanOrEqual(1200);
    }

    const coverEntry = [...entries.entries()].find(([name]) =>
      /^OEBPS\/cover\.(jpe?g)$/.test(name),
    );
    expect(coverEntry).toBeDefined();
    const coverMeta = await sharp(coverEntry![1]).metadata();
    expect(coverMeta.format).toBe("jpeg");
    expect(coverMeta.width).toBe(1200);
    expect(coverMeta.height).toBe(1600);
  });

  it("デモデータの SVG data URL を含む投稿も JPEG 化および width/height 付きで EPUB 生成できること", async () => {
    const demoPost = sampleDemoFeedData.posts[0];
    const epubBuffer = await renderEpubToBuffer(
      {
        items: [demoPost],
        metadata: {
          title: "デモ結合テスト",
          author: "demo_100days",
          contact: "",
          instagramUrl: "https://www.instagram.com/demo_100days/",
          language: "ja",
        },
      },
      { tempPrefix: "epub-demo-integration-", fetchMediaBinaries },
    );

    const entries = readEpubEntries(epubBuffer);
    const chapter = entries.get(`OEBPS/${demoPost.id}.xhtml`)?.toString("utf-8") ?? "";
    expect(chapter).not.toContain("<style>");
    expect(chapter).toMatch(/<img\b[^>]*width="\d+"[^>]*height="\d+"[^>]*\/>/);

    const embeddedImages = [...entries.entries()].filter(
      ([name]) => name.startsWith("OEBPS/images/") && !name.endsWith("/"),
    );
    expect(embeddedImages).toHaveLength(1);
    const meta = await sharp(embeddedImages[0][1]).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width ?? 0).toBeLessThanOrEqual(1200);
    expect(meta.height ?? 0).toBeLessThanOrEqual(1200);
  });
});
