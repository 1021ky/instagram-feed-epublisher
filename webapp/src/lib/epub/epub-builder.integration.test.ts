/**
 * @file EPUB 実生成出力（画像最適化・width/height属性・外部style.css統一）の結合テスト。
 */
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { inflateRawSync } from "node:zlib";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleDemoFeedData } from "@/lib/demo/sampleData";
import { buildEpub } from "./epub-builder";

/** 元の fetch 実装をテスト後に復元するための退避参照 */
const originalFetch = globalThis.fetch;

/**
 * ZIP バイナリから全エントリ（パス -> 内容 Buffer）を抽出する。
 * 外部 CLI（unzip 等）に依存せず CI / ローカル双方で決定論的に検証するためのヘルパー。
 */
function extractZipEntries(zipBuffer: Buffer): Map<string, Buffer> {
  // End of Central Directory (EOCD) シグネチャ 0x06054b50 を末尾から探索
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= Math.max(0, zipBuffer.length - 65557); i -= 1) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("ZIP の EOCD レコードが見つかりません");
  }

  const centralDirCount = zipBuffer.readUInt16LE(eocdOffset + 10);
  let offset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const entries = new Map<string, Buffer>();

  for (let index = 0; index < centralDirCount; index += 1) {
    const compressionMethod = zipBuffer.readUInt16LE(offset + 10);
    const compressedSize = zipBuffer.readUInt32LE(offset + 20);
    const fileNameLength = zipBuffer.readUInt16LE(offset + 28);
    const extraFieldLength = zipBuffer.readUInt16LE(offset + 30);
    const commentLength = zipBuffer.readUInt16LE(offset + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(offset + 42);
    const fileName = zipBuffer.toString("utf-8", offset + 46, offset + 46 + fileNameLength);

    const localNameLength = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLength = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
    const rawData = zipBuffer.subarray(dataStart, dataStart + compressedSize);

    const content =
      compressionMethod === 0
        ? Buffer.from(rawData)
        : compressionMethod === 8
          ? inflateRawSync(rawData)
          : Buffer.alloc(0);

    entries.set(fileName, content);
    offset += 46 + fileNameLength + extraFieldLength + commentLength;
  }

  return entries;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("EPUB 実生成出力の結合検証 (buildEpub)", () => {
  it("フィクスチャ画像から生成した EPUB が軽量化され、XHTML に width/height 付与と外部 style.css 統一が反映されていること", async () => {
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

    const tempDir = await mkdtemp(path.join(os.tmpdir(), "epub-integration-"));
    try {
      const epubPath = await buildEpub(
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
              caption: "サンプル投稿2",
              media_url: "https://example.com/sample02.png",
              permalink: "https://www.instagram.com/p/sample2/",
              timestamp: "2026-01-02T00:00:00.000Z",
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
        tempDir,
      );

      const epubStat = await stat(epubPath);
      const rawInputTotal = fixture1.length + fixture2.length;
      // 非圧縮 PNG 合計（約 1.19MB）から大幅に削減されていること
      expect(epubStat.size).toBeLessThan(rawInputTotal * 0.4);

      const entries = extractZipEntries(await readFile(epubPath));

      const styleCss = entries.get("OEBPS/style.css")?.toString("utf-8") ?? "";
      expect(styleCss).toContain("max-width: 100%");

      const chapter1 = entries.get("OEBPS/p1.xhtml")?.toString("utf-8") ?? "";
      const chapter2 = entries.get("OEBPS/p2.xhtml")?.toString("utf-8") ?? "";

      expect(chapter1).toContain('<link rel="stylesheet" type="text/css" href="style.css" />');
      expect(chapter1).not.toContain("<style>");
      expect(chapter1).toMatch(/<img\b[^>]*width="602"[^>]*height="603"[^>]*\/>/);

      expect(chapter2).toContain('<link rel="stylesheet" type="text/css" href="style.css" />');
      expect(chapter2).not.toContain("<style>");
      expect(chapter2).toMatch(/<img\b[^>]*width="1176"[^>]*height="1183"[^>]*\/>/);

      const embeddedImages = [...entries.entries()].filter(
        ([name]) => name.startsWith("OEBPS/images/") && !name.endsWith("/"),
      );
      expect(embeddedImages).toHaveLength(2);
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
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("デモデータの SVG data URL を含む投稿も JPEG 化および width/height 付きで EPUB 生成できること", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "epub-demo-integration-"));
    try {
      const demoPost = sampleDemoFeedData.posts[0];
      const epubPath = await buildEpub(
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
        tempDir,
      );

      const entries = extractZipEntries(await readFile(epubPath));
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
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
