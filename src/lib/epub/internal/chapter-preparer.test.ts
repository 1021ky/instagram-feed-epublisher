/**
 * @file EPUB チャプター材料準備（並列メディア取得・順序保証・カルーセル統合・章タイトル展開）の単体テスト。
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InstagramMedia } from "@/lib/instagram";
import {
  fetchMediaBinaries,
  INSTAGRAM_MEDIA_FETCH_CONCURRENCY,
} from "@/lib/instagram/index.server";
import { prepareChapters as prepareChaptersWithDependencies } from "./chapter-preparer";

/** 元の fetch 実装（テスト後に確実に復元する） */
const originalFetch = globalThis.fetch;

/** テスト用の実サンプル画像（PNG）パス */
const sampleImagePath = path.resolve(
  process.cwd(),
  "src/__fixtures__/images/feed_img_sample01.png",
);

/** Instagram 公開取得ポートを注入してチャプターを準備します。 */
function prepareChapters(input: Parameters<typeof prepareChaptersWithDependencies>[0]) {
  return prepareChaptersWithDependencies(input, fetchMediaBinaries);
}

/**
 * テスト用の非同期遅延ヘルパー。
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * 外部画像 CDN 応答を模擬する Response を生成します。
 */
function createImageResponse(imageBytes: Buffer): Response {
  const arrayBuffer = imageBytes.buffer.slice(
    imageBytes.byteOffset,
    imageBytes.byteOffset + imageBytes.byteLength,
  );
  return {
    ok: true,
    status: 200,
    arrayBuffer: async () => arrayBuffer,
  } as Response;
}

describe("EPUB チャプター材料準備 (prepareChapters)", () => {
  let tempDir: string;
  let sampleImageBytes: Buffer;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "chapter-preparer-test-"));
    sampleImageBytes = await readFile(sampleImagePath);
    globalThis.fetch = vi
      .fn()
      .mockImplementation(async () => createImageResponse(sampleImageBytes));
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    await rm(tempDir, { recursive: true, force: true });
  });

  it("選択された投稿のみを指定順（asc）でチャプター構築し画像ファイルを保存する", async () => {
    const sortableItems: InstagramMedia[] = [
      {
        id: "newest",
        caption: "Newest",
        media_url: "https://cdn.example.com/newest.jpg",
        permalink: "https://instagram.com/p/newest",
        timestamp: "2026-09-03T00:00:00.000Z",
      },
      {
        id: "oldest",
        caption: "Oldest",
        media_url: "https://cdn.example.com/oldest.jpg",
        permalink: "https://instagram.com/p/oldest",
        timestamp: "2026-09-01T00:00:00.000Z",
      },
      {
        id: "middle",
        caption: "Middle",
        media_url: "https://cdn.example.com/middle.jpg",
        permalink: "https://instagram.com/p/middle",
        timestamp: "2026-09-02T00:00:00.000Z",
      },
    ];

    const chapters = await prepareChapters({
      items: sortableItems,
      selectedMediaIds: ["middle", "oldest"],
      sortOrder: "asc",
      chapterTitleTemplate: "Day {N} ({YYYY/MM/DD})",
      timeZone: "UTC",
      outputDir: tempDir,
    });

    expect(chapters.map((chapter) => chapter.filename)).toEqual(["oldest.xhtml", "middle.xhtml"]);
    expect(chapters.map((chapter) => chapter.title)).toEqual([
      "Day 1 (2026/09/01)",
      "Day 2 (2026/09/02)",
    ]);
    expect(existsSync(path.join(tempDir, "oldest.jpg"))).toBe(true);
    expect(existsSync(path.join(tempDir, "middle.jpg"))).toBe(true);
    expect(existsSync(path.join(tempDir, "newest.jpg"))).toBe(false);
    expect(chapters[0]?.data).toContain(
      `<img src="file://${path.join(tempDir, "oldest.jpg")}" alt="Instagram Post Image" width="602" height="603"/>`,
    );
  });

  it("不正なtimestampを持つ投稿は末尾に元順のまま配置し、日付部分へ元文字列を出力する", async () => {
    const mixedTimestampItems: InstagramMedia[] = [
      {
        id: "invalid-1",
        caption: "Invalid 1",
        media_url: "https://cdn.example.com/i1.jpg",
        permalink: "https://instagram.com/p/i1",
        timestamp: "not-a-date",
      },
      {
        id: "valid-1",
        caption: "Valid 1",
        media_url: "https://cdn.example.com/v1.jpg",
        permalink: "https://instagram.com/p/v1",
        timestamp: "2026-09-01T00:00:00.000Z",
      },
      {
        id: "valid-2",
        caption: "Valid 2",
        media_url: "https://cdn.example.com/v2.jpg",
        permalink: "https://instagram.com/p/v2",
        timestamp: "2026-09-02T00:00:00.000Z",
      },
      {
        id: "invalid-2",
        caption: "Invalid 2",
        media_url: "https://cdn.example.com/i2.jpg",
        permalink: "https://instagram.com/p/i2",
        timestamp: "still-not-a-date",
      },
    ];

    const chapters = await prepareChapters({
      items: mixedTimestampItems,
      sortOrder: "asc",
      timeZone: "UTC",
      outputDir: tempDir,
    });

    expect(chapters.map((chapter) => chapter.filename)).toEqual([
      "valid-1.xhtml",
      "valid-2.xhtml",
      "invalid-1.xhtml",
      "invalid-2.xhtml",
    ]);
    expect(chapters.map((chapter) => chapter.title)).toEqual([
      "Post 1: 2026/09/01",
      "Post 2: 2026/09/02",
      "Post 3: not-a-date",
      "Post 4: still-not-a-date",
    ]);
  });

  it("カルーセル投稿は選択された複数画像を1ポスト1チャプターにまとめ、0枚選択投稿はスキップして後続番号を詰める", async () => {
    const carouselIncluded: InstagramMedia = {
      id: "carousel-1",
      caption: "旅の思い出アルバム",
      media_type: "CAROUSEL_ALBUM",
      media_url: "https://cdn.example.com/c1.jpg",
      permalink: "https://instagram.com/p/carousel-1",
      timestamp: "2026-09-01T00:00:00.000Z",
      children: {
        data: [
          { id: "child-1", media_type: "IMAGE", media_url: "https://cdn.example.com/c1.jpg" },
          { id: "child-2", media_type: "IMAGE", media_url: "https://cdn.example.com/c2.jpg" },
          { id: "child-3", media_type: "IMAGE", media_url: "https://cdn.example.com/c3.jpg" },
        ],
      },
    };
    const carouselSkipped: InstagramMedia = {
      id: "carousel-2",
      caption: "空カルーセル",
      media_type: "CAROUSEL_ALBUM",
      media_url: "https://cdn.example.com/e1.jpg",
      permalink: "https://instagram.com/p/empty",
      timestamp: "2026-09-02T00:00:00.000Z",
      children: {
        data: [{ id: "e-1", media_type: "IMAGE", media_url: "https://cdn.example.com/e1.jpg" }],
      },
    };
    const singleAfter: InstagramMedia = {
      id: "keep-post",
      caption: "残す投稿",
      media_type: "IMAGE",
      media_url: "https://cdn.example.com/keep.jpg",
      permalink: "https://instagram.com/p/keep",
      timestamp: "2026-09-03T00:00:00.000Z",
    };

    const chapters = await prepareChapters({
      items: [carouselIncluded, carouselSkipped, singleAfter],
      sortOrder: "asc",
      timeZone: "UTC",
      selectedCarouselChildren: {
        "carousel-1": ["child-1", "child-3"],
        "carousel-2": [],
      },
      outputDir: tempDir,
    });

    expect(chapters.map((chapter) => chapter.filename)).toEqual([
      "carousel-1.xhtml",
      "keep-post.xhtml",
    ]);
    expect(chapters.map((chapter) => chapter.title)).toEqual([
      "Post 1: 2026/09/01",
      "Post 2: 2026/09/03",
    ]);
    expect(chapters[0]?.data).toContain(`file://${path.join(tempDir, "carousel-1_1.jpg")}`);
    expect(chapters[0]?.data).toContain(`file://${path.join(tempDir, "carousel-1_2.jpg")}`);
    expect(chapters[0]?.data).toContain('<div class="carousel-page">');
    expect(chapters[0]?.data).toContain('<p class="caption">旅の思い出アルバム</p>');
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    expect(globalThis.fetch).toHaveBeenCalledWith("https://cdn.example.com/c1.jpg");
    expect(globalThis.fetch).toHaveBeenCalledWith("https://cdn.example.com/c3.jpg");
    expect(globalThis.fetch).toHaveBeenCalledWith("https://cdn.example.com/keep.jpg");
    expect(globalThis.fetch).not.toHaveBeenCalledWith("https://cdn.example.com/c2.jpg");
    expect(globalThis.fetch).not.toHaveBeenCalledWith("https://cdn.example.com/e1.jpg");
  });

  it("複数投稿のメディア取得を同時実行数上限内で並列実行する", async () => {
    const manyItems: InstagramMedia[] = Array.from({ length: 12 }, (_, index) => ({
      id: `post-${index + 1}`,
      caption: `Post ${index + 1}`,
      media_url: `https://cdn.example.com/post-${index + 1}.jpg`,
      permalink: `https://instagram.com/p/${index + 1}`,
      timestamp: new Date(Date.UTC(2026, 8, index + 1)).toISOString(),
    }));

    let inFlight = 0;
    let maxInFlight = 0;

    globalThis.fetch = vi.fn().mockImplementation(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await delay(15);
      inFlight -= 1;
      return createImageResponse(sampleImageBytes);
    });

    const chapters = await prepareChapters({
      items: manyItems,
      sortOrder: "asc",
      outputDir: tempDir,
    });

    expect(INSTAGRAM_MEDIA_FETCH_CONCURRENCY).toBe(5);
    expect(maxInFlight).toBe(INSTAGRAM_MEDIA_FETCH_CONCURRENCY);
    expect(chapters).toHaveLength(12);
    expect(globalThis.fetch).toHaveBeenCalledTimes(12);
  });

  it("ダウンロード完了順が前後してもソート順どおりにチャプター順序を維持する", async () => {
    const orderedItems: InstagramMedia[] = [
      {
        id: "post-3",
        caption: "Third",
        media_url: "https://cdn.example.com/post-3.jpg",
        permalink: "https://instagram.com/p/3",
        timestamp: "2026-09-03T00:00:00.000Z",
      },
      {
        id: "post-1",
        caption: "First",
        media_url: "https://cdn.example.com/post-1.jpg",
        permalink: "https://instagram.com/p/1",
        timestamp: "2026-09-01T00:00:00.000Z",
      },
      {
        id: "post-2",
        caption: "Second",
        media_url: "https://cdn.example.com/post-2.jpg",
        permalink: "https://instagram.com/p/2",
        timestamp: "2026-09-02T00:00:00.000Z",
      },
      {
        id: "post-4",
        caption: "Fourth",
        media_url: "https://cdn.example.com/post-4.jpg",
        permalink: "https://instagram.com/p/4",
        timestamp: "2026-09-04T00:00:00.000Z",
      },
    ];

    const delayByUrl: Record<string, number> = {
      "https://cdn.example.com/post-1.jpg": 45,
      "https://cdn.example.com/post-2.jpg": 30,
      "https://cdn.example.com/post-3.jpg": 15,
      "https://cdn.example.com/post-4.jpg": 5,
    };
    const completedUrls: string[] = [];

    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      await delay(delayByUrl[url] ?? 0);
      completedUrls.push(url);
      return createImageResponse(sampleImageBytes);
    });

    const chapters = await prepareChapters({
      items: orderedItems,
      sortOrder: "asc",
      timeZone: "UTC",
      outputDir: tempDir,
    });

    expect(completedUrls).not.toEqual([
      "https://cdn.example.com/post-1.jpg",
      "https://cdn.example.com/post-2.jpg",
      "https://cdn.example.com/post-3.jpg",
      "https://cdn.example.com/post-4.jpg",
    ]);
    expect(chapters.map((chapter) => chapter.filename)).toEqual([
      "post-1.xhtml",
      "post-2.xhtml",
      "post-3.xhtml",
      "post-4.xhtml",
    ]);
    expect(chapters.map((chapter) => chapter.title)).toEqual([
      "Post 1: 2026/09/01",
      "Post 2: 2026/09/02",
      "Post 3: 2026/09/03",
      "Post 4: 2026/09/04",
    ]);
  });

  it("カルーセル展開時のダウンロード完了順が前後してもスライド順を厳密に維持する", async () => {
    const carouselAndSingleItems: InstagramMedia[] = [
      {
        id: "carousel-a",
        caption: "アルバムA",
        media_type: "CAROUSEL_ALBUM",
        media_url: "https://cdn.example.com/a1.jpg",
        permalink: "https://instagram.com/p/carousel-a",
        timestamp: "2026-09-01T00:00:00.000Z",
        children: {
          data: [
            { id: "a-1", media_type: "IMAGE", media_url: "https://cdn.example.com/a1.jpg" },
            { id: "a-2", media_type: "IMAGE", media_url: "https://cdn.example.com/a2.jpg" },
            { id: "a-3", media_type: "IMAGE", media_url: "https://cdn.example.com/a3.jpg" },
          ],
        },
      },
      {
        id: "single-b",
        caption: "単体B",
        media_type: "IMAGE",
        media_url: "https://cdn.example.com/b.jpg",
        permalink: "https://instagram.com/p/single-b",
        timestamp: "2026-09-02T00:00:00.000Z",
      },
    ];

    const delayByUrl: Record<string, number> = {
      "https://cdn.example.com/a1.jpg": 40,
      "https://cdn.example.com/a2.jpg": 25,
      "https://cdn.example.com/a3.jpg": 5,
      "https://cdn.example.com/b.jpg": 10,
    };
    const completedUrls: string[] = [];

    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      await delay(delayByUrl[url] ?? 0);
      completedUrls.push(url);
      return createImageResponse(sampleImageBytes);
    });

    const chapters = await prepareChapters({
      items: carouselAndSingleItems,
      sortOrder: "asc",
      timeZone: "UTC",
      outputDir: tempDir,
    });

    expect(completedUrls).not.toEqual([
      "https://cdn.example.com/a1.jpg",
      "https://cdn.example.com/a2.jpg",
      "https://cdn.example.com/a3.jpg",
      "https://cdn.example.com/b.jpg",
    ]);
    expect(chapters.map((chapter) => chapter.filename)).toEqual([
      "carousel-a.xhtml",
      "single-b.xhtml",
    ]);
    expect(chapters.map((chapter) => chapter.title)).toEqual([
      "Post 1: 2026/09/01",
      "Post 2: 2026/09/02",
    ]);
    const carouselHtml = chapters[0]?.data ?? "";
    const pos1 = carouselHtml.indexOf("carousel-a_1.jpg");
    const pos2 = carouselHtml.indexOf("carousel-a_2.jpg");
    const pos3 = carouselHtml.indexOf("carousel-a_3.jpg");
    expect(pos1).toBeGreaterThan(-1);
    expect(pos1).toBeLessThan(pos2);
    expect(pos2).toBeLessThan(pos3);
  });

  it("並列ダウンロードの途中でHTTPエラーが発生した場合は未着手タスクを起動せず例外を送出する", async () => {
    const manyItems: InstagramMedia[] = Array.from({ length: 12 }, (_, index) => ({
      id: `post-${index + 1}`,
      caption: `Post ${index + 1}`,
      media_url: `https://cdn.example.com/post-${index + 1}.jpg`,
      permalink: `https://instagram.com/p/${index + 1}`,
      timestamp: new Date(Date.UTC(2026, 8, index + 1)).toISOString(),
    }));

    const startedUrls: string[] = [];

    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      startedUrls.push(url);
      if (url === "https://cdn.example.com/post-2.jpg") {
        await delay(5);
        return { ok: false, status: 500 } as Response;
      }
      await delay(30);
      return createImageResponse(sampleImageBytes);
    });

    await expect(
      prepareChapters({
        items: manyItems,
        sortOrder: "asc",
        outputDir: tempDir,
      }),
    ).rejects.toThrow("画像の取得に失敗しました: 500");

    expect(startedUrls.length).toBeLessThanOrEqual(INSTAGRAM_MEDIA_FETCH_CONCURRENCY);
  });

  it("画像最適化がフォールバックした場合でも width/height 省略でチャプター生成を継続する", async () => {
    const invalidBytes = Buffer.from("not-an-image-buffer");
    globalThis.fetch = vi.fn().mockResolvedValue(createImageResponse(invalidBytes));

    const chapters = await prepareChapters({
      items: [
        {
          id: "fallback-post",
          caption: "フォールバック投稿",
          media_url: "https://cdn.example.com/fallback.jpg",
          permalink: "https://instagram.com/p/fallback",
          timestamp: "2026-09-01T00:00:00.000Z",
        },
      ],
      sortOrder: "asc",
      timeZone: "UTC",
      outputDir: tempDir,
    });

    expect(chapters).toHaveLength(1);
    expect(chapters[0]?.data).toContain(
      `<img src="file://${path.join(tempDir, "fallback-post.jpg")}" alt="Instagram Post Image"/>`,
    );
    expect(chapters[0]?.data).not.toContain("width=");
    expect(chapters[0]?.data).not.toContain("height=");
  });
});
