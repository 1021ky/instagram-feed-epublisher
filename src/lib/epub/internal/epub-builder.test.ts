/**
 * @file 固定レイアウト EPUB ビルダー（揃った材料から .epub を組み立てる処理）の単体テスト。
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readEpubEntries } from "@/__fixtures__/epub-zip";
import type { EpubBuildMaterials } from "../types";
import { renderCoverJpg } from "./cover-renderer";
import { buildEpub, EPUB_TOC_TITLE } from "./epub-builder";
import { createSubsetFonts } from "./font-subsetter";

/** テスト用の実サンプル画像パス */
const sampleImagePath = path.resolve(
  process.cwd(),
  "src/__fixtures__/images/feed_img_sample01.png",
);

describe("固定レイアウト EPUB ビルド処理 (buildEpub)", () => {
  let fixturesDir: string;
  let tempDir: string;
  let coverPath: string;
  let fontPaths: [string, string];

  beforeAll(async () => {
    fixturesDir = await mkdtemp(path.join(os.tmpdir(), "epub-builder-fixtures-"));
    coverPath = await renderCoverJpg(
      {
        title: "Test Book",
        author: "Test Author",
        contact: "contact@example.com",
        instagramUrl: "https://instagram.com/test",
      },
      fixturesDir,
      "navy",
    );
    const subset = await createSubsetFonts("第1章最初の本文第2章", fixturesDir);
    fontPaths = subset.fontPaths;
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "epub-builder-test-"));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  afterAll(async () => {
    await rm(fixturesDir, { recursive: true, force: true });
  });

  it("固定レイアウト EPUB（OPF・viewport・見開き属性・TTF フォント・manifest のみの nav 目次）を生成する", async () => {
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
          filename: "post-1-photo-1.xhtml",
          excludeFromToc: false,
          properties: "page-spread-left",
          data: `<div class="photo-page"><img class="photo-image" src="file://${sampleImagePath}" alt="第1章 の写真" width="602" height="603" /></div>`,
        },
        {
          title: "第1章",
          filename: "post-1-caption-1.xhtml",
          excludeFromToc: true,
          properties: "page-spread-right",
          data: '<div class="caption-page"><h1 class="caption-title">第1章</h1><p class="caption">最初の本文</p></div>',
        },
      ],
      coverPath,
      cssContent: "body { width: 1200px; height: 1920px; }",
      fontPaths,
    };

    const outputPath = await buildEpub(materials, tempDir);

    expect(outputPath).toBe(path.join(tempDir, "instagram-feed.epub"));
    expect(existsSync(outputPath)).toBe(true);

    const epubBuffer = await readFile(outputPath);
    const entries = readEpubEntries(epubBuffer);

    expect(entries.get("mimetype")?.toString("utf8")).toBe("application/epub+zip");
    expect(entries.get("OEBPS/style.css")?.toString("utf8")).toContain("width: 1200px");

    const opfContent = entries.get("OEBPS/content.opf")?.toString("utf8") ?? "";
    expect(opfContent).toContain("Test Book Title");
    expect(opfContent).toContain("Test Author Name");
    expect(opfContent).toContain('xml:lang="ja"');
    expect(opfContent).toContain('<meta property="rendition:layout">pre-paginated</meta>');
    expect(opfContent).toContain('<meta property="rendition:orientation">auto</meta>');
    expect(opfContent).toContain('<meta property="rendition:spread">landscape</meta>');
    expect(opfContent).toContain('<meta name="fixed-layout" content="true" />');
    expect(opfContent).toContain('<meta name="original-resolution" content="1200x1920" />');
    expect(opfContent).toContain('<meta name="orientation-lock" content="none" />');
    expect(opfContent).not.toContain("book-type");
    expect(opfContent).not.toContain("RegionMagnification");
    expect(opfContent).toMatch(/<dc:date>\d{4}-\d{2}-\d{2}<\/dc:date>/);
    expect(opfContent).toContain('media-type="font/ttf"');
    expect(opfContent).toContain('page-progression-direction="ltr"');
    expect(opfContent).toContain('idref="cover" properties="rendition:page-spread-center"');
    expect(opfContent).toContain('properties="page-spread-left"');
    expect(opfContent).toContain('properties="page-spread-right"');
    // toc.xhtml は manifest の nav のみに置き、spine からは除外する
    expect(opfContent).toContain(
      'id="toc" href="toc.xhtml" media-type="application/xhtml+xml" properties="nav"',
    );
    expect(opfContent).not.toContain('<itemref idref="toc"');
    expect(opfContent.indexOf("post-1-photo-1.xhtml")).toBeLessThan(
      opfContent.indexOf("post-1-caption-1.xhtml"),
    );

    const uidMatch = opfContent.match(/<dc:identifier id="BookId">([^<]+)<\/dc:identifier>/);
    expect(uidMatch?.[1]).toMatch(/^urn:uuid:/);

    const tocXhtml = entries.get("OEBPS/toc.xhtml")?.toString("utf8") ?? "";
    expect(tocXhtml).toContain(EPUB_TOC_TITLE);
    expect(tocXhtml).toContain('href="post-1-photo-1.xhtml"');
    expect(tocXhtml).not.toContain('href="post-1-caption-1.xhtml"');
    expect(tocXhtml).toContain("表紙");
    expect(tocXhtml).toContain("本文");

    const tocNcx = entries.get("OEBPS/toc.ncx")?.toString("utf8") ?? "";
    expect(tocNcx).toContain(`content="${uidMatch?.[1]}"`);
    expect(tocNcx).toContain("第1章");
    expect(tocNcx).not.toContain('src="toc.xhtml"');

    const coverXhtml = entries.get("OEBPS/cover.xhtml")?.toString("utf8") ?? "";
    expect(coverXhtml).toContain('<meta name="viewport" content="width=1200, height=1920" />');
    expect(coverXhtml).toContain('preserveAspectRatio="xMidYMid meet"');

    const photoXhtml = entries.get("OEBPS/post-1-photo-1.xhtml")?.toString("utf8") ?? "";
    expect(photoXhtml).toContain('<meta charset="UTF-8" />');
    expect(photoXhtml).toContain('<meta name="viewport" content="width=1200, height=1920" />');
    expect(photoXhtml).toMatch(/<img\b[^>]*width="602"[^>]*height="603"[^>]*\/>/);

    const captionXhtml = entries.get("OEBPS/post-1-caption-1.xhtml")?.toString("utf8") ?? "";
    expect(captionXhtml).toContain('<meta name="viewport" content="width=1200, height=1920" />');
    expect(captionXhtml).toContain("最初の本文");

    expect(entries.has("OEBPS/fonts/NotoSansJP-Regular.ttf")).toBe(true);
    expect(entries.has("OEBPS/fonts/NotoSansJP-Bold.ttf")).toBe(true);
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
