/**
 * @file EPUB ビルダー（揃った材料から .epub ファイルを組み立てる処理）の単体テスト。
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readEpubEntries } from "@/__fixtures__/epub-zip";
import { buildEpub, EPUB_TOC_TITLE } from "@/lib/epub/epub-builder";
import { renderCoverJpg } from "@/lib/epub/cover-renderer";
import type { EpubBuildMaterials } from "@/lib/epub/types";

/** テスト用の実サンプル画像パス */
const sampleImagePath = path.resolve(
  process.cwd(),
  "src/__fixtures__/images/feed_img_sample01.png",
);

describe("EPUB ビルド処理 (buildEpub)", () => {
  let tempDir: string;
  let coverPath: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "epub-builder-test-"));
    coverPath = await renderCoverJpg(
      {
        title: "Test Book",
        author: "Test Author",
        contact: "contact@example.com",
        instagramUrl: "https://instagram.com/test",
      },
      tempDir,
      "navy",
    );
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("揃った材料から有効なEPUBファイルを生成し、チャプター・CSS・メタデータ・日本語目次タイトルを同梱する", async () => {
    const materials: EpubBuildMaterials = {
      metadata: {
        title: "Test Book Title",
        author: "Test Author Name",
        contact: "contact@example.com",
        instagramUrl: "https://instagram.com/test",
        language: "ja",
      },
      chapters: [
        {
          title: "第1章",
          filename: "post-1.xhtml",
          data: `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>第1章</title></head><body><h1>第1章</h1><img src="file://${sampleImagePath}" alt="sample" /><p>最初の本文</p></body></html>`,
        },
        {
          title: "第2章",
          filename: "post-2.xhtml",
          data: `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>第2章</title></head><body><h1>第2章</h1><p>2番目の本文</p></body></html>`,
        },
      ],
      coverPath,
      cssContent: "body { font-family: sans-serif; }",
    };

    const outputPath = await buildEpub(materials, tempDir);

    expect(outputPath).toBe(path.join(tempDir, "instagram-feed.epub"));
    expect(existsSync(outputPath)).toBe(true);

    const epubBuffer = await readFile(outputPath);
    const entries = readEpubEntries(epubBuffer);

    expect(entries.get("mimetype")?.toString("utf8")).toBe("application/epub+zip");
    expect(entries.get("OEBPS/style.css")?.toString("utf8")).toContain("font-family: sans-serif");

    const opfContent = entries.get("OEBPS/content.opf")?.toString("utf8") ?? "";
    expect(opfContent).toContain("Test Book Title");
    expect(opfContent).toContain("Test Author Name");
    expect(opfContent.indexOf("post-1.xhtml")).toBeLessThan(opfContent.indexOf("post-2.xhtml"));

    expect(entries.get("OEBPS/toc.xhtml")?.toString("utf8")).toContain(EPUB_TOC_TITLE);
    expect(entries.get("OEBPS/toc.ncx")?.toString("utf8")).toContain(EPUB_TOC_TITLE);

    expect(entries.get("OEBPS/post-1.xhtml")?.toString("utf8")).toContain("最初の本文");
    expect(entries.get("OEBPS/post-2.xhtml")?.toString("utf8")).toContain("2番目の本文");
  });

  it("存在しない出力先ディレクトリを指定した場合は例外を送出する", async () => {
    const materials: EpubBuildMaterials = {
      metadata: {
        title: "Invalid Dir Book",
        author: "Author",
        contact: "",
        instagramUrl: "",
      },
      chapters: [
        {
          title: "章1",
          filename: "chapter-1.xhtml",
          data: "<p>body</p>",
        },
      ],
      coverPath,
      cssContent: "",
    };

    await expect(
      buildEpub(materials, path.join(tempDir, "non-existent", "nested-dir")),
    ).rejects.toThrow();
  });
});
