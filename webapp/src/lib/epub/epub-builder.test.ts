/**
 * @file EPUBビルダーの単体テスト。
 */
import { expect, test, vi, describe, beforeEach } from "vitest";
import {
  mockMediaBasic,
  mockMediaWithSpecialChars,
  mockMediaWithNewlines,
} from "@/__fixtures__/instagram-media";
import path from "path";
import type { InstagramMedia } from "@/lib/instagram/types";

// EPubクラスのrenderメソッドをspyとして保持
const mockRender = vi.fn().mockResolvedValue(undefined);
const capturedEpubOptions: Array<Record<string, unknown>> = [];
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
  loadLayoutTemplate: vi.fn().mockResolvedValue({ layoutHtml: "x", cssContent: "y" }),
  renderChapterHtml: vi.fn().mockReturnValue("<html></html>"),
}));

vi.mock("@/lib/epub/cover-renderer", () => ({
  renderCoverJpg: vi.fn().mockResolvedValue("/tmp/cover.jpg"),
}));

import { buildEpub, MEDIA_DOWNLOAD_CONCURRENCY } from "./epub-builder";
import { downloadMedia } from "@/lib/epub/media-downloader";
import { loadLayoutTemplate, renderChapterHtml } from "@/lib/epub/template-renderer";
import { renderCoverJpg } from "@/lib/epub/cover-renderer";

/**
 * テスト用の非同期遅延ヘルパー。
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

const items = [
  {
    id: "1",
    media_url: "x",
    permalink: "p",
    timestamp: "t",
  },
];

describe("EPUB ビルド処理 (buildEpub)", () => {
  // 各テスト前にモックの状態をリセット
  beforeEach(() => {
    vi.clearAllMocks();
    // mockRenderおよび依存モックをデフォルトの成功状態に戻す
    mockRender.mockResolvedValue(undefined);
    vi.mocked(downloadMedia).mockReset().mockResolvedValue("/tmp/1.jpg");
    vi.mocked(loadLayoutTemplate)
      .mockReset()
      .mockResolvedValue({ layoutHtml: "x", cssContent: "y" });
    vi.mocked(renderChapterHtml).mockReset().mockReturnValue("<html></html>");
    vi.mocked(renderCoverJpg).mockReset().mockResolvedValue("/tmp/cover.jpg");
    capturedEpubOptions.length = 0;
    capturedEpubOutputPaths.length = 0;
  });

  test("出力パスを返す", async () => {
    const output = await buildEpub(
      {
        items,
        metadata: {
          title: "title",
          author: "author",
          contact: "contact",
          instagramUrl: "url",
        },
      },
      "/tmp",
    );
    expect(output).toBe("/tmp/instagram-feed.epub");
  });

  test("renderエラー時は例外を投げる", async () => {
    // このテストのためにrenderをエラーを投げるように設定
    mockRender.mockRejectedValue(new Error("render error"));

    await expect(
      buildEpub(
        {
          items,
          metadata: {
            title: "title",
            author: "author",
            contact: "contact",
            instagramUrl: "url",
          },
        },
        "/tmp",
      ),
    ).rejects.toThrow("render error");
  });

  test("フィクスチャを使用してEPUB生成フローをテスト", async () => {
    const { downloadMedia } = await import("@/lib/epub/media-downloader");
    const { renderChapterHtml } = await import("@/lib/epub/template-renderer");
    const { renderCoverJpg } = await import("@/lib/epub/cover-renderer");

    // テスト用のダミー画像パスを取得
    const fixtureImagePath = path.resolve(
      process.cwd(),
      "src/__fixtures__/images/feed_img_sample01.png",
    );

    // downloadMediaモックをダミー画像パスを返すように設定
    vi.mocked(downloadMedia).mockResolvedValue(fixtureImagePath);

    const epubInput = {
      items: [mockMediaBasic, mockMediaWithSpecialChars, mockMediaWithNewlines],
      metadata: {
        title: "Test EPUB with Fixtures",
        author: "Test Author",
        contact: "test@example.com",
        instagramUrl: "https://instagram.com/testuser",
        language: "ja",
      },
    };

    const outputPath = await buildEpub(epubInput, "/tmp");

    // buildEpubが正常に完了すること
    expect(outputPath).toBe("/tmp/instagram-feed.epub");

    // downloadMediaが各アイテムに対して呼ばれたことを確認
    expect(downloadMedia).toHaveBeenCalledTimes(3);

    // renderChapterHtmlが各アイテムに対して呼ばれたことを確認
    expect(renderChapterHtml).toHaveBeenCalledTimes(3);

    // renderCoverJpgが呼ばれたことを確認
    expect(renderCoverJpg).toHaveBeenCalledTimes(1);
  });

  test("選択された投稿のみを指定順で章に含める", async () => {
    const { downloadMedia } = await import("@/lib/epub/media-downloader");
    const { renderChapterHtml } = await import("@/lib/epub/template-renderer");
    const { renderCoverJpg } = await import("@/lib/epub/cover-renderer");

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
        metadata: {
          title: "title",
          author: "author",
          contact: "contact",
          instagramUrl: "url",
        },
        coverTheme: "purple",
        sortOrder: "asc",
        selectedMediaIds: ["middle", "oldest"],
      },
      "/tmp",
    );

    expect(downloadMedia).toHaveBeenNthCalledWith(1, sortableItems[1], "/tmp");
    expect(downloadMedia).toHaveBeenNthCalledWith(2, sortableItems[2], "/tmp");
    expect(downloadMedia).toHaveBeenCalledTimes(2);
    expect(renderChapterHtml).toHaveBeenCalledTimes(2);
    expect(renderCoverJpg).toHaveBeenCalledWith(
      {
        title: "title",
        author: "author",
        contact: "contact",
        instagramUrl: "url",
      },
      "/tmp",
      "purple",
    );
    expect(capturedEpubOptions[0]?.content).toEqual([
      { title: "Oldest", data: "<html></html>", filename: "oldest.xhtml" },
      { title: "Middle", data: "<html></html>", filename: "middle.xhtml" },
    ]);
    expect(capturedEpubOutputPaths[0]).toBe("/tmp/instagram-feed.epub");
  });

  test("トップレベルのcoverTheme未指定時、metadata.coverThemeが表紙生成に反映される", async () => {
    const { renderCoverJpg } = await import("@/lib/epub/cover-renderer");

    await buildEpub(
      {
        items,
        metadata: {
          title: "title",
          author: "author",
          contact: "contact",
          instagramUrl: "url",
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

  test("不正なtimestampを持つ投稿は末尾に元順のまま配置する", async () => {
    const { downloadMedia } = await import("@/lib/epub/media-downloader");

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
      {
        id: "valid-2",
        caption: "Valid 2",
        media_url: "z",
        permalink: "p3",
        timestamp: "2026-09-02T00:00:00.000Z",
      },
      {
        id: "invalid-2",
        caption: "Invalid 2",
        media_url: "w",
        permalink: "p4",
        timestamp: "still-not-a-date",
      },
    ];

    await buildEpub(
      {
        items: mixedTimestampItems,
        metadata: {
          title: "title",
          author: "author",
          contact: "contact",
          instagramUrl: "url",
        },
        sortOrder: "asc",
      },
      "/tmp",
    );

    expect(downloadMedia).toHaveBeenNthCalledWith(1, mixedTimestampItems[1], "/tmp");
    expect(downloadMedia).toHaveBeenNthCalledWith(2, mixedTimestampItems[2], "/tmp");
    expect(downloadMedia).toHaveBeenNthCalledWith(3, mixedTimestampItems[0], "/tmp");
    expect(downloadMedia).toHaveBeenNthCalledWith(4, mixedTimestampItems[3], "/tmp");
  });

  test("カルーセル投稿は選択された複数枚を1ページ1画像として連番ページに展開する", async () => {
    const { downloadMedia } = await import("@/lib/epub/media-downloader");
    const { renderChapterHtml } = await import("@/lib/epub/template-renderer");

    vi.mocked(downloadMedia)
      .mockResolvedValueOnce("/tmp/carousel-1_1.jpg")
      .mockResolvedValueOnce("/tmp/carousel-1_2.jpg");

    const carouselItem: InstagramMedia = {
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

    await buildEpub(
      {
        items: [carouselItem],
        metadata: {
          title: "title",
          author: "author",
          contact: "contact",
          instagramUrl: "url",
        },
        selectedCarouselChildren: {
          "carousel-1": ["child-1", "child-3"],
        },
      },
      "/tmp",
    );

    expect(downloadMedia).toHaveBeenCalledTimes(2);
    expect(downloadMedia).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        id: "carousel-1_1",
        media_type: "IMAGE",
        media_url: "https://example.com/c1.jpg",
      }),
      "/tmp",
    );
    expect(downloadMedia).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        id: "carousel-1_2",
        media_type: "IMAGE",
        media_url: "https://example.com/c3.jpg",
      }),
      "/tmp",
    );
    expect(renderChapterHtml).toHaveBeenCalledTimes(2);
    expect(renderChapterHtml).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      carouselItem,
      "file:///tmp/carousel-1_1.jpg",
      { pageIndex: 0, totalPages: 2 },
    );
    expect(renderChapterHtml).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      carouselItem,
      "file:///tmp/carousel-1_2.jpg",
      { pageIndex: 1, totalPages: 2 },
    );
    expect(capturedEpubOptions[0]?.content).toEqual([
      { title: "旅の思い出アルバム (1/2)", data: "<html></html>", filename: "carousel-1_1.xhtml" },
      { title: "旅の思い出アルバム (2/2)", data: "<html></html>", filename: "carousel-1_2.xhtml" },
    ]);
  });

  test("複数投稿のメディア取得を同時実行数上限内で並列実行する", async () => {
    const manyItems: InstagramMedia[] = Array.from({ length: 12 }, (_, index) => ({
      id: `post-${index + 1}`,
      caption: `Post ${index + 1}`,
      media_url: `https://example.com/${index + 1}.jpg`,
      permalink: `https://instagram.com/p/${index + 1}`,
      timestamp: new Date(Date.UTC(2026, 8, index + 1)).toISOString(),
    }));

    let inFlight = 0;
    let maxInFlight = 0;

    vi.mocked(downloadMedia).mockImplementation(async (item) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await delay(15);
      inFlight -= 1;
      return `/tmp/${item.id}.jpg`;
    });

    await buildEpub(
      {
        items: manyItems,
        metadata: {
          title: "title",
          author: "author",
          contact: "contact",
          instagramUrl: "url",
        },
        sortOrder: "asc",
      },
      "/tmp",
    );

    expect(MEDIA_DOWNLOAD_CONCURRENCY).toBe(5);
    expect(maxInFlight).toBe(MEDIA_DOWNLOAD_CONCURRENCY);
    expect(downloadMedia).toHaveBeenCalledTimes(12);
  });

  test("ダウンロード完了順が前後してもソート順どおりにチャプター順序を維持する", async () => {
    const orderedItems: InstagramMedia[] = [
      {
        id: "post-3",
        caption: "Third",
        media_url: "https://example.com/3.jpg",
        permalink: "p3",
        timestamp: "2026-09-03T00:00:00.000Z",
      },
      {
        id: "post-1",
        caption: "First",
        media_url: "https://example.com/1.jpg",
        permalink: "p1",
        timestamp: "2026-09-01T00:00:00.000Z",
      },
      {
        id: "post-2",
        caption: "Second",
        media_url: "https://example.com/2.jpg",
        permalink: "p2",
        timestamp: "2026-09-02T00:00:00.000Z",
      },
      {
        id: "post-4",
        caption: "Fourth",
        media_url: "https://example.com/4.jpg",
        permalink: "p4",
        timestamp: "2026-09-04T00:00:00.000Z",
      },
    ];

    const delayById: Record<string, number> = {
      "post-1": 45,
      "post-2": 30,
      "post-3": 15,
      "post-4": 5,
    };
    const completedIds: string[] = [];

    vi.mocked(downloadMedia).mockImplementation(async (item) => {
      await delay(delayById[item.id] ?? 0);
      completedIds.push(item.id);
      return `/tmp/${item.id}.jpg`;
    });
    vi.mocked(renderChapterHtml).mockImplementation((_template, _item, imagePath) => {
      return `<html><body>${imagePath}</body></html>`;
    });

    await buildEpub(
      {
        items: orderedItems,
        metadata: {
          title: "title",
          author: "author",
          contact: "contact",
          instagramUrl: "url",
        },
        sortOrder: "asc",
      },
      "/tmp",
    );

    expect(completedIds).not.toEqual(["post-1", "post-2", "post-3", "post-4"]);
    expect(capturedEpubOptions[0]?.content).toEqual([
      {
        title: "First",
        data: "<html><body>file:///tmp/post-1.jpg</body></html>",
        filename: "post-1.xhtml",
      },
      {
        title: "Second",
        data: "<html><body>file:///tmp/post-2.jpg</body></html>",
        filename: "post-2.xhtml",
      },
      {
        title: "Third",
        data: "<html><body>file:///tmp/post-3.jpg</body></html>",
        filename: "post-3.xhtml",
      },
      {
        title: "Fourth",
        data: "<html><body>file:///tmp/post-4.jpg</body></html>",
        filename: "post-4.xhtml",
      },
    ]);
  });

  test("カルーセル展開時のダウンロード完了順が前後してもスライド順と連番を厳密に維持する", async () => {
    const carouselAndSingleItems: InstagramMedia[] = [
      {
        id: "carousel-a",
        caption: "アルバムA",
        media_type: "CAROUSEL_ALBUM",
        media_url: "https://example.com/a1.jpg",
        permalink: "https://instagram.com/p/carousel-a",
        timestamp: "2026-09-01T00:00:00.000Z",
        children: {
          data: [
            { id: "a-1", media_type: "IMAGE", media_url: "https://example.com/a1.jpg" },
            { id: "a-2", media_type: "IMAGE", media_url: "https://example.com/a2.jpg" },
            { id: "a-3", media_type: "IMAGE", media_url: "https://example.com/a3.jpg" },
          ],
        },
      },
      {
        id: "single-b",
        caption: "単体B",
        media_type: "IMAGE",
        media_url: "https://example.com/b.jpg",
        permalink: "https://instagram.com/p/single-b",
        timestamp: "2026-09-02T00:00:00.000Z",
      },
    ];

    const delayById: Record<string, number> = {
      "carousel-a_1": 40,
      "carousel-a_2": 25,
      "carousel-a_3": 5,
      "single-b": 10,
    };
    const completedIds: string[] = [];

    vi.mocked(downloadMedia).mockImplementation(async (item) => {
      await delay(delayById[item.id] ?? 0);
      completedIds.push(item.id);
      return `/tmp/${item.id}.jpg`;
    });
    vi.mocked(renderChapterHtml).mockImplementation((_template, _item, imagePath, options) => {
      const suffix = options?.totalPages
        ? `:${(options.pageIndex ?? 0) + 1}/${options.totalPages}`
        : "";
      return `<html><body>${imagePath}${suffix}</body></html>`;
    });

    await buildEpub(
      {
        items: carouselAndSingleItems,
        metadata: {
          title: "title",
          author: "author",
          contact: "contact",
          instagramUrl: "url",
        },
        sortOrder: "asc",
      },
      "/tmp",
    );

    expect(completedIds).not.toEqual(["carousel-a_1", "carousel-a_2", "carousel-a_3", "single-b"]);
    expect(capturedEpubOptions[0]?.content).toEqual([
      {
        title: "アルバムA (1/3)",
        data: "<html><body>file:///tmp/carousel-a_1.jpg:1/3</body></html>",
        filename: "carousel-a_1.xhtml",
      },
      {
        title: "アルバムA (2/3)",
        data: "<html><body>file:///tmp/carousel-a_2.jpg:2/3</body></html>",
        filename: "carousel-a_2.xhtml",
      },
      {
        title: "アルバムA (3/3)",
        data: "<html><body>file:///tmp/carousel-a_3.jpg:3/3</body></html>",
        filename: "carousel-a_3.xhtml",
      },
      {
        title: "単体B",
        data: "<html><body>file:///tmp/single-b.jpg</body></html>",
        filename: "single-b.xhtml",
      },
    ]);
  });

  test("選択画像が0枚のカルーセル投稿はスキップして残りの投稿のみ処理する", async () => {
    const mixedItems: InstagramMedia[] = [
      {
        id: "empty-carousel",
        caption: "空カルーセル",
        media_type: "CAROUSEL_ALBUM",
        media_url: "https://example.com/e1.jpg",
        permalink: "https://instagram.com/p/empty",
        timestamp: "2026-09-01T00:00:00.000Z",
        children: {
          data: [{ id: "e-1", media_type: "IMAGE", media_url: "https://example.com/e1.jpg" }],
        },
      },
      {
        id: "keep-post",
        caption: "残す投稿",
        media_type: "IMAGE",
        media_url: "https://example.com/keep.jpg",
        permalink: "https://instagram.com/p/keep",
        timestamp: "2026-09-02T00:00:00.000Z",
      },
    ];

    await buildEpub(
      {
        items: mixedItems,
        metadata: {
          title: "title",
          author: "author",
          contact: "contact",
          instagramUrl: "url",
        },
        sortOrder: "asc",
        selectedCarouselChildren: {
          "empty-carousel": [],
        },
      },
      "/tmp",
    );

    expect(downloadMedia).toHaveBeenCalledTimes(1);
    expect(downloadMedia).toHaveBeenCalledWith(mixedItems[1], "/tmp");
    expect(capturedEpubOptions[0]?.content).toEqual([
      { title: "残す投稿", data: "<html></html>", filename: "keep-post.xhtml" },
    ]);
  });

  test("並列ダウンロードの途中でエラーが発生した場合は未着手タスクを起動せず例外を送出する", async () => {
    const manyItems: InstagramMedia[] = Array.from({ length: 12 }, (_, index) => ({
      id: `post-${index + 1}`,
      caption: `Post ${index + 1}`,
      media_url: `https://example.com/${index + 1}.jpg`,
      permalink: `https://instagram.com/p/${index + 1}`,
      timestamp: new Date(Date.UTC(2026, 8, index + 1)).toISOString(),
    }));

    const startedIds: string[] = [];

    vi.mocked(downloadMedia).mockImplementation(async (item) => {
      startedIds.push(item.id);
      if (item.id === "post-2") {
        await delay(5);
        throw new Error("画像の取得に失敗しました: 500");
      }
      await delay(30);
      return `/tmp/${item.id}.jpg`;
    });

    await expect(
      buildEpub(
        {
          items: manyItems,
          metadata: {
            title: "title",
            author: "author",
            contact: "contact",
            instagramUrl: "url",
          },
          sortOrder: "asc",
        },
        "/tmp",
      ),
    ).rejects.toThrow("画像の取得に失敗しました: 500");

    expect(startedIds.length).toBeLessThanOrEqual(MEDIA_DOWNLOAD_CONCURRENCY);
    expect(mockRender).not.toHaveBeenCalled();
  });
});
