/**
 * @file EPUB 材料集約（テンプレート・固定レイアウトページ群・表紙画像・サブセットTTFフォント準備）の単体テスト。
 */
import { existsSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstagramMedia } from "@/lib/instagram";
import { fetchMediaBinaries } from "@/lib/instagram/index.server";
import type { CoverThemeId } from "../types";
import { prepareEpubMaterials } from "./epub-material-preparer";

/** 元の fetch 実装（テスト後に確実に復元する） */
const originalFetch = globalThis.fetch;

/** テスト用の実サンプル画像パス */
const sampleImagePath = path.resolve(
  process.cwd(),
  "src/__fixtures__/images/feed_img_sample01.png",
);

/** 材料準備テスト用の基本投稿フィクスチャ */
const sampleItems: InstagramMedia[] = [
  {
    id: "post-1",
    caption: "最初の投稿",
    media_url: "https://cdn.example.com/post-1.jpg",
    permalink: "https://instagram.com/p/1",
    timestamp: "2026-09-01T00:00:00.000Z",
  },
];

describe("EPUB 材料準備 (prepareEpubMaterials)", () => {
  let tempDir: string;
  let sampleImageBytes: Buffer;

  beforeAll(async () => {
    sampleImageBytes = await readFile(sampleImagePath);
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "epub-materials-test-"));
    globalThis.fetch = vi.fn().mockImplementation(
      async () =>
        ({
          ok: true,
          status: 200,
          arrayBuffer: async () =>
            sampleImageBytes.buffer.slice(
              sampleImageBytes.byteOffset,
              sampleImageBytes.byteOffset + sampleImageBytes.byteLength,
            ),
        }) as Response,
    );
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    await rm(tempDir, { recursive: true, force: true });
  });

  it("固定レイアウトCSS・写真/キャプションページ群・表紙JPEG・サブセットTTFフォントを揃えた材料オブジェクトを返す", async () => {
    const materials = await prepareEpubMaterials(
      {
        items: sampleItems,
        metadata: {
          title: "テスト書籍",
          author: "テスト著者",
          contact: "contact@example.com",
          instagramUrl: "https://instagram.com/test",
          language: "ja",
        },
        coverTheme: "ivory",
        sortOrder: "asc",
      },
      tempDir,
      fetchMediaBinaries,
    );

    expect(materials.metadata.title).toBe("テスト書籍");
    expect(materials.cssContent).toContain(".photo-page");
    expect(materials.cssContent).toContain(".caption-page");
    expect(materials.chapters).toHaveLength(2);
    expect(materials.chapters.map((chapter) => chapter.filename)).toEqual([
      "post-1-photo-1.xhtml",
      "post-1-caption-1.xhtml",
    ]);
    expect(materials.coverPath).toBe(path.join(tempDir, "cover.jpg"));
    expect(existsSync(materials.coverPath)).toBe(true);
    expect(statSync(materials.coverPath).size).toBeGreaterThan(1000);
    expect(materials.fontPaths).toHaveLength(2);
    for (const fontPath of materials.fontPaths ?? []) {
      expect(existsSync(fontPath)).toBe(true);
      expect(fontPath.endsWith(".ttf")).toBe(true);
    }
  });

  it.each<{
    label: string;
    topLevelTheme?: CoverThemeId;
    metadataTheme?: CoverThemeId;
  }>([
    { label: "トップレベル coverTheme 指定時", topLevelTheme: "purple", metadataTheme: "ivory" },
    { label: "metadata.coverTheme フォールバック時", metadataTheme: "slate" },
    { label: "テーマ未指定時（デフォルト navy）" },
  ])("$label に表紙JPEGを正常に生成する", async ({ topLevelTheme, metadataTheme }) => {
    const materials = await prepareEpubMaterials(
      {
        items: sampleItems,
        metadata: {
          title: "テーマ検証書籍",
          author: "著者",
          contact: "",
          instagramUrl: "https://instagram.com/test",
          ...(metadataTheme ? { coverTheme: metadataTheme } : {}),
        },
        ...(topLevelTheme ? { coverTheme: topLevelTheme } : {}),
      },
      tempDir,
      fetchMediaBinaries,
    );

    expect(existsSync(materials.coverPath)).toBe(true);
    expect(statSync(materials.coverPath).size).toBeGreaterThan(1000);
  });
});
