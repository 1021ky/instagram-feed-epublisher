/**
 * @file 固定レイアウト EPUB 3 実生成パイプライン（画像最適化・見開き分離・長文分割・サブセットTTF・1600x2560表紙・XHTML検証）の結合テスト。
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseHTML } from "linkedom";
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

describe("固定レイアウト EPUB 3 実生成出力の結合検証 (renderEpubToBuffer)", () => {
  it("単体・カルーセル・長文キャプション投稿から固定レイアウト EPUB 3 が軽量に生成され全 XHTML・アセット参照が整合していること", async () => {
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
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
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

    const longCaption = "京都の街並みを記録した写真集の長文キャプションです。".repeat(60);

    const epubBuffer = await renderEpubToBuffer(
      {
        items: [
          {
            id: "p1",
            caption: longCaption,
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
          title: "結合テスト写真集",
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
    // サブセット TTF 2本を含めても元の非圧縮 PNG 合計より十分に軽量であること
    expect(epubBuffer.length).toBeLessThan(rawInputTotal * 0.75);

    const entries = readEpubEntries(epubBuffer);

    const styleCss = entries.get("OEBPS/style.css")?.toString("utf-8") ?? "";
    expect(styleCss).toContain(".photo-page");
    expect(styleCss).toContain(".caption-page");
    expect(styleCss).toContain("fonts/NotoSansJP-Regular.ttf");

    const opf = entries.get("OEBPS/content.opf")?.toString("utf-8") ?? "";
    const tocXhtml = entries.get("OEBPS/toc.xhtml")?.toString("utf-8") ?? "";
    const tocNcx = entries.get("OEBPS/toc.ncx")?.toString("utf-8") ?? "";
    // EJS テンプレートコメントが出力へ漏れず XML 宣言が先頭バイトから始まること
    expect(opf.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(tocXhtml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(tocNcx.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(opf).not.toContain("役割:");
    expect(tocXhtml).not.toContain("役割:");
    expect(tocNcx).not.toContain("役割:");
    expect(opf).toContain('<meta property="rendition:layout">pre-paginated</meta>');
    expect(opf).toContain('<meta name="fixed-layout" content="true" />');
    expect(opf).toContain('<meta name="original-resolution" content="1200x1920" />');
    expect(opf).toContain('media-type="font/ttf"');

    // 投稿 p1 は写真 1 枚 + 長文キャプション複数ページへ分割されること
    expect(entries.has("OEBPS/p1-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/p1-caption-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/p1-caption-2.xhtml")).toBe(true);

    // 投稿 p2 はカルーセル写真 2 枚 + キャプション 1 ページへ展開されること
    expect(entries.has("OEBPS/p2-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/p2-photo-2.xhtml")).toBe(true);
    expect(entries.has("OEBPS/p2-caption-1.xhtml")).toBe(true);

    // 全 XHTML ファイルが viewport 宣言を持ち、XML パースエラー 0 件であること
    const xhtmlEntries = [...entries.entries()].filter(([name]) => name.endsWith(".xhtml"));
    expect(xhtmlEntries.length).toBeGreaterThanOrEqual(7);
    for (const [, buf] of xhtmlEntries) {
      const content = buf.toString("utf-8");
      expect(content).toContain('<meta name="viewport" content="width=1200, height=1920" />');
      expect(content).not.toContain("<style>");
      const { document } = parseHTML(content);
      expect(document.querySelectorAll("parsererror")).toHaveLength(0);
    }

    const p1Photo = entries.get("OEBPS/p1-photo-1.xhtml")?.toString("utf-8") ?? "";
    const p2Photo1 = entries.get("OEBPS/p2-photo-1.xhtml")?.toString("utf-8") ?? "";
    const p2Photo2 = entries.get("OEBPS/p2-photo-2.xhtml")?.toString("utf-8") ?? "";
    expect(p1Photo).toMatch(/<img\b[^>]*width="602"[^>]*height="603"[^>]*\/>/);
    expect(p2Photo1).toMatch(/<img\b[^>]*width="1176"[^>]*height="1183"[^>]*\/>/);
    expect(p2Photo2).toMatch(/<img\b[^>]*width="602"[^>]*height="603"[^>]*\/>/);

    // 埋め込みフォント 2 本がサブセット化されて同梱されていること
    const regularFont = entries.get("OEBPS/fonts/NotoSansJP-Regular.ttf");
    const boldFont = entries.get("OEBPS/fonts/NotoSansJP-Bold.ttf");
    expect(regularFont?.byteLength ?? 0).toBeGreaterThan(1000);
    expect(regularFont?.byteLength ?? 0).toBeLessThan(500_000);
    expect(boldFont?.byteLength ?? 0).toBeGreaterThan(1000);
    expect(boldFont?.byteLength ?? 0).toBeLessThan(500_000);

    const embeddedImages = entries
      .entries()
      .filter(([name]) => name.startsWith("OEBPS/images/") && !name.endsWith("/"))
      .toArray();
    expect(embeddedImages).toHaveLength(3);
    for (const [, imageBuffer] of embeddedImages) {
      const meta = await sharp(imageBuffer).metadata();
      expect(meta.format).toBe("jpeg");
      expect(meta.space).toBe("srgb");
      expect(meta.hasAlpha).toBe(false);
      expect(meta.exif).toBeUndefined();
      expect(meta.width ?? 0).toBeLessThanOrEqual(1600);
      expect(meta.height ?? 0).toBeLessThanOrEqual(1600);
    }

    const coverEntry = entries.entries().find(([name]) => /^OEBPS\/cover\.(jpe?g)$/.test(name));
    expect(coverEntry).toBeDefined();
    const coverMeta = await sharp(coverEntry![1]).metadata();
    expect(coverMeta.format).toBe("jpeg");
    expect(coverMeta.space).toBe("srgb");
    expect(coverMeta.width).toBe(1600);
    expect(coverMeta.height).toBe(2560);
  });

  it("デモデータの SVG data URL を含む投稿も固定レイアウト写真ページ・キャプションページ付きで EPUB 生成できること", async () => {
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
    const photoPage = entries.get(`OEBPS/${demoPost.id}-photo-1.xhtml`)?.toString("utf-8") ?? "";
    const captionPage =
      entries.get(`OEBPS/${demoPost.id}-caption-1.xhtml`)?.toString("utf-8") ?? "";
    expect(photoPage).not.toContain("<style>");
    expect(photoPage).toContain('<meta name="viewport" content="width=1200, height=1920" />');
    expect(photoPage).toMatch(/<img\b[^>]*width="\d+"[^>]*height="\d+"[^>]*\/>/);
    expect(captionPage).toContain('<meta name="viewport" content="width=1200, height=1920" />');

    const embeddedImages = entries
      .entries()
      .filter(([name]) => name.startsWith("OEBPS/images/") && !name.endsWith("/"))
      .toArray();
    expect(embeddedImages).toHaveLength(1);
    const meta = await sharp(embeddedImages[0][1]).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width ?? 0).toBeLessThanOrEqual(1600);
    expect(meta.height ?? 0).toBeLessThanOrEqual(1600);
  });
});
