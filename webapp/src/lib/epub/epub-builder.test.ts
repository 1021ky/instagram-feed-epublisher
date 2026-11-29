import path from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  mockMediaBasic,
  mockMediaWithNewlines,
  mockMediaWithSpecialChars,
} from "@/__fixtures__/instagram-media";
import type { InstagramMedia } from "@/lib/instagram/types";

/** EPub クラスの render メソッドを監視するモック関数 */
const mockRender = vi.fn().mockResolvedValue(undefined);
/** EPub コンストラクタへ渡されたオプションの記録配列 */
const capturedEpubOptions: Array<Record<string, unknown>> = [];
/** EPub コンストラクタへ渡された出力パスの記録配列 */
const capturedEpubOutputPaths: string[] = [];

vi.mock("@lesjoursfr/html-to-epub", () => ({
  EPub: class {
    constructor(options: Record<string, unknown>, outputPath: string) {
      capturedEpubOptions.push(options);
      capturedEpubOutputPaths.push(outputPath);
    }

    render(): Promise<void> {
      return mockRender();
    }
  },
}));

vi.mock("@/lib/epub/media-downloader", () => ({
  downloadMedia: vi.fn().mockResolvedValue("/tmp/1.jpg"),
}));

vi.mock("@/lib/epub/template-renderer", () => ({
  loadLayoutCss: vi.fn().mockResolvedValue("body { margin: 0; }"),
  renderChapterHtml: vi.fn().mockResolvedValue("<p>rendered</p>"),
}));

vi.mock("@/lib/epub/cover-renderer", () => ({
  renderCoverJpg: vi.fn().mockResolvedValue("/tmp/cover.jpg"),
}));

import { buildEpub, EPUB_TOC_TITLE } from "./epub-builder";

/** 最小構成の単一投稿データ */
const baseItems: InstagramMedia[] = [
  {
    id: "1",
    media_url: "x",
    permalink: "p",
    timestamp: "2026-09-01T16:00:00.000Z",
  },
];

/** テスト共通の最小メタデータ */
const baseMetadata = {
  title: "title",
  author: "author",
  contact: "contact",
  instagramUrl: "url",
};

describe("EPUB ビルド処理 (buildEpub)", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockRender.mockResolvedValue(undefined);
    capturedEpubOptions.length = 0;
    capturedEpubOutputPaths.length = 0;

    const { downloadMedia } = await import("@/lib/epub/media-downloader");
    vi.mocked(downloadMedia).mockResolvedValue("/tmp/1.jpg");
    const { loadLayoutCss, renderChapterHtml } = await import("@/lib/epub/template-renderer");
    vi.mocked(loadLayoutCss).mockResolvedValue("body { margin: 0; }");
    vi.mocked(renderChapterHtml).mockResolvedValue("<p>rendered</p>");
  });

  test("出力パスを返し、目次タイトルに「目次」を設定すること", async () => {
    const output = await buildEpub(
      {
        items: baseItems,
        metadata: baseMetadata,
        timeZone: "Asia/Tokyo",
      },
      "/tmp",
    );

    expect(output).toBe("/tmp/instagram-feed.epub");
    expect(capturedEpubOptions[0]?.tocTitle).toBe(EPUB_TOC_TITLE);
    expect(capturedEpubOptions[0]?.tocTitle).toBe("目次");
    expect(capturedEpubOptions[0]?.content).toEqual([
      {
        title: "Post 1: 2026/09/02",
        data: "<p>rendered</p>",
        filename: "1.xhtml",
      },
    ]);
  });

  test("render エラー時は例外を投げること", async () => {
    mockRender.mockRejectedValue(new Error("render error"));

    await expect(
      buildEpub(
        {
          items: baseItems,
          metadata: baseMetadata,
        },
        "/tmp",
      ),
    ).rejects.toThrow("render error");
  });

  test("フィクスチャを使用して全件のダウンロード・レンダリング・表紙生成を実行すること", async () => {
    const { downloadMedia } = await import("@/lib/epub/media-downloader");
    const { renderChapterHtml } = await import("@/lib/epub/template-renderer");
    const { renderCoverJpg } = await import("@/lib/epub/cover-renderer");

    const fixtureImagePath = path.resolve(
      process.cwd(),
      "src/__fixtures__/images/feed_img_sample01.png",
    );
    vi.mocked(downloadMedia).mockResolvedValue(fixtureImagePath);

    const outputPath = await buildEpub(
      {
        items: [mockMediaBasic, mockMediaWithSpecialChars, mockMediaWithNewlines],
        metadata: {
          title: "Test EPUB with Fixtures",
          author: "Test Author",
          contact: "test@example.com",
          instagramUrl: "https://instagram.com/testuser",
          language: "ja",
        },
      },
      "/tmp",
    );

    expect(outputPath).toBe("/tmp/instagram-feed.epub");
    expect(downloadMedia).toHaveBeenCalledTimes(3);
    expect(renderChapterHtml).toHaveBeenCalledTimes(3);
    expect(renderCoverJpg).toHaveBeenCalledTimes(1);
  });

  test.each([
    {
      label: "昇順 (asc) で掲載順 1, 2 として採番する",
      sortOrder: "asc" as const,
      expectedTitles: ["Day 1 (2026/09/01)", "Day 2 (2026/09/02)"],
      expectedFilenames: ["oldest.xhtml", "middle.xhtml"],
    },
    {
      label: "降順 (desc) でも掲載順 1, 2 として採番する",
      sortOrder: "desc" as const,
      expectedTitles: ["Day 1 (2026/09/02)", "Day 2 (2026/09/01)"],
      expectedFilenames: ["middle.xhtml", "oldest.xhtml"],
    },
  ])(
    "選択された投稿のみをカスタムテンプレートで展開し、$label こと",
    async ({ sortOrder, expectedTitles, expectedFilenames }) => {
      const sortableItems: InstagramMedia[] = [
        {
          id: "newest",
          caption: "Newest",
          media_url: "x",
          permalink: "p1",
          timestamp: "2026-09-03T00:00:00.000Z",
        },
        {
          id: "oldest",
          caption: "Oldest",
          media_url: "y",
          permalink: "p2",
          timestamp: "2026-09-01T00:00:00.000Z",
        },
        {
          id: "middle",
          caption: "Middle",
          media_url: "z",
          permalink: "p3",
          timestamp: "2026-09-02T00:00:00.000Z",
        },
      ];

      await buildEpub(
        {
          items: sortableItems,
          metadata: baseMetadata,
          coverTheme: "purple",
          sortOrder,
          chapterTitleTemplate: "Day {N} ({YYYY/MM/DD})",
          timeZone: "UTC",
          selectedMediaIds: ["middle", "oldest"],
        },
        "/tmp",
      );

      expect(capturedEpubOptions[0]?.content).toEqual([
        { title: expectedTitles[0], data: "<p>rendered</p>", filename: expectedFilenames[0] },
        { title: expectedTitles[1], data: "<p>rendered</p>", filename: expectedFilenames[1] },
      ]);
      expect(capturedEpubOutputPaths[0]).toBe("/tmp/instagram-feed.epub");
    },
  );

  test("トップレベルの coverTheme 未指定時、metadata.coverTheme が表紙生成に反映されること", async () => {
    const { renderCoverJpg } = await import("@/lib/epub/cover-renderer");

    await buildEpub(
      {
        items: baseItems,
        metadata: {
          ...baseMetadata,
          coverTheme: "ivory",
        },
      },
      "/tmp",
    );

    expect(renderCoverJpg).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "title",
        coverTheme: "ivory",
      }),
      "/tmp",
      "ivory",
    );
  });

  test("不正な timestamp を持つ投稿は末尾に元順のまま配置し、日付部分へ元文字列を出力すること", async () => {
    const mixedTimestampItems: InstagramMedia[] = [
      {
        id: "invalid-1",
        caption: "Invalid 1",
        media_url: "x",
        permalink: "p1",
        timestamp: "not-a-date",
      },
      {
        id: "valid-1",
        caption: "Valid 1",
        media_url: "y",
        permalink: "p2",
        timestamp: "2026-09-01T00:00:00.000Z",
      },
    ];

    await buildEpub(
      {
        items: mixedTimestampItems,
        metadata: baseMetadata,
        sortOrder: "asc",
        timeZone: "UTC",
      },
      "/tmp",
    );

    expect(capturedEpubOptions[0]?.content).toEqual([
      { title: "Post 1: 2026/09/01", data: "<p>rendered</p>", filename: "valid-1.xhtml" },
      { title: "Post 2: not-a-date", data: "<p>rendered</p>", filename: "invalid-1.xhtml" },
    ]);
  });

  test("カルーセル投稿は選択された複数画像を1ポスト1チャプターにまとめ、0枚選択投稿はスキップして後続番号を詰めること", async () => {
    const { downloadMedia } = await import("@/lib/epub/media-downloader");
    const { renderChapterHtml } = await import("@/lib/epub/template-renderer");

    vi.mocked(downloadMedia)
      .mockResolvedValueOnce("/tmp/carousel-1_1.jpg")
      .mockResolvedValueOnce("/tmp/carousel-1_2.jpg")
      .mockResolvedValueOnce("/tmp/single-3.jpg");

    const carouselIncluded: InstagramMedia = {
      id: "carousel-1",
      caption: "旅の思い出アルバム",
      media_type: "CAROUSEL_ALBUM",
      media_url: "https://example.com/c1.jpg",
      permalink: "https://instagram.com/p/carousel-1",
      timestamp: "2026-09-01T00:00:00.000Z",
      children: {
        data: [
          { id: "child-1", media_type: "IMAGE", media_url: "https://example.com/c1.jpg" },
          { id: "child-2", media_type: "IMAGE", media_url: "https://example.com/c2.jpg" },
          { id: "child-3", media_type: "IMAGE", media_url: "https://example.com/c3.jpg" },
        ],
      },
    };
    const carouselSkipped: InstagramMedia = {
      id: "carousel-2",
      caption: "スキップ対象カルーセル",
      media_type: "CAROUSEL_ALBUM",
      media_url: "https://example.com/s1.jpg",
      permalink: "https://instagram.com/p/carousel-2",
      timestamp: "2026-09-02T00:00:00.000Z",
      children: {
        data: [{ id: "skip-1", media_type: "IMAGE", media_url: "https://example.com/s1.jpg" }],
      },
    };
    const singleAfter: InstagramMedia = {
      id: "single-3",
      caption: "次の通常投稿",
      media_type: "IMAGE",
      media_url: "https://example.com/single-3.jpg",
      permalink: "https://instagram.com/p/single-3",
      timestamp: "2026-09-03T00:00:00.000Z",
    };

    await buildEpub(
      {
        items: [carouselIncluded, carouselSkipped, singleAfter],
        metadata: baseMetadata,
        sortOrder: "asc",
        timeZone: "UTC",
        selectedCarouselChildren: {
          "carousel-1": ["child-1", "child-3"],
          "carousel-2": [],
        },
      },
      "/tmp",
    );

    expect(downloadMedia).toHaveBeenCalledTimes(3);
    expect(renderChapterHtml).toHaveBeenCalledTimes(2);
    expect(renderChapterHtml).toHaveBeenNthCalledWith(1, {
      title: "Post 1: 2026/09/01",
      imagePaths: ["file:///tmp/carousel-1_1.jpg", "file:///tmp/carousel-1_2.jpg"],
      caption: "旅の思い出アルバム",
      postUrl: "https://instagram.com/p/carousel-1",
    });
    expect(renderChapterHtml).toHaveBeenNthCalledWith(2, {
      title: "Post 2: 2026/09/03",
      imagePaths: ["file:///tmp/single-3.jpg"],
      caption: "次の通常投稿",
      postUrl: "https://instagram.com/p/single-3",
    });
    expect(capturedEpubOptions[0]?.content).toEqual([
      { title: "Post 1: 2026/09/01", data: "<p>rendered</p>", filename: "carousel-1.xhtml" },
      { title: "Post 2: 2026/09/03", data: "<p>rendered</p>", filename: "single-3.xhtml" },
    ]);
  });
});
