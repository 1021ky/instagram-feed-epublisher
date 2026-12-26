/**
 * @file 固定レイアウト EPUB チャプター材料準備（並列メディア取得・見開き分離・カルーセル展開・長文分割）の単体テスト。
 */
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { delay as mswDelay, http, HttpResponse } from "msw";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { InstagramMedia } from "@/lib/instagram";
import {
  fetchMediaBinaries,
  INSTAGRAM_MEDIA_FETCH_CONCURRENCY,
} from "@/lib/instagram/index.server";
import { mswServer } from "../../../../test-fakes/msw/server";
import { prepareChapters as prepareChaptersWithDependencies } from "./chapter-preparer";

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
 * 外部画像 CDN 応答を模擬する MSW HttpResponse を生成します。
 */
function createImageResponse(imageBytes: Buffer): Response {
  const arrayBuffer = imageBytes.buffer.slice(
    imageBytes.byteOffset,
    imageBytes.byteOffset + imageBytes.byteLength,
  );
  return HttpResponse.arrayBuffer(arrayBuffer, {
    status: 200,
    headers: { "Content-Type": "image/png" },
  });
}

describe("固定レイアウト EPUB ページ準備 (prepareChapters)", () => {
  let tempDir: string;
  let sampleImageBytes: Buffer;
  let requestedUrls: string[];

  beforeAll(async () => {
    sampleImageBytes = await readFile(sampleImagePath);
  });

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "chapter-preparer-test-"));
    requestedUrls = [];
    mswServer.use(
      http.get("https://cdn.example.com/*", ({ request }) => {
        requestedUrls.push(request.url);
        return createImageResponse(sampleImageBytes);
      }),
    );
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("選択された投稿のみを指定順（asc）で写真ページ（左・目次あり）とキャプションページ（右・目次除外）へ展開する", async () => {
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

    expect(chapters.map((chapter) => chapter.filename)).toEqual([
      "oldest-photo-1.xhtml",
      "oldest-caption-1.xhtml",
      "middle-photo-1.xhtml",
      "middle-caption-1.xhtml",
    ]);
    expect(chapters.map((chapter) => chapter.excludeFromToc)).toEqual([false, true, false, true]);
    expect(chapters.map((chapter) => chapter.properties)).toEqual([
      "page-spread-left",
      "page-spread-right",
      "page-spread-left",
      "page-spread-right",
    ]);
    expect(chapters.filter((chapter) => !chapter.excludeFromToc).map((c) => c.title)).toEqual([
      "Day 1 (2026/09/01)",
      "Day 2 (2026/09/02)",
    ]);
    expect(existsSync(path.join(tempDir, "oldest.jpg"))).toBe(true);
    expect(existsSync(path.join(tempDir, "middle.jpg"))).toBe(true);
    expect(existsSync(path.join(tempDir, "newest.jpg"))).toBe(false);
    expect(chapters[0]?.data).toContain(
      `<img class="photo-image" src="file://${path.join(tempDir, "oldest.jpg")}" alt="Day 1 (2026/09/01) の写真" width="602" height="603"/>`,
    );
    expect(chapters[1]?.data).toContain('<h1 class="caption-title">Day 1 (2026/09/01)</h1>');
    expect(chapters[1]?.data).toContain('<p class="caption">Oldest</p>');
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

    const tocEntries = chapters.filter((chapter) => !chapter.excludeFromToc);
    expect(tocEntries.map((chapter) => chapter.filename)).toEqual([
      "valid-1-photo-1.xhtml",
      "valid-2-photo-1.xhtml",
      "invalid-1-photo-1.xhtml",
      "invalid-2-photo-1.xhtml",
    ]);
    expect(tocEntries.map((chapter) => chapter.title)).toEqual([
      "Post 1: 2026/09/01",
      "Post 2: 2026/09/02",
      "Post 3: not-a-date",
      "Post 4: still-not-a-date",
    ]);
  });

  it("カルーセル投稿は写真ページ群の後ろにキャプションページを配置し、目次は先頭 1 件のみ・0 枚選択投稿はスキップして採番を詰める", async () => {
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
      "carousel-1-photo-1.xhtml",
      "carousel-1-photo-2.xhtml",
      "carousel-1-caption-1.xhtml",
      "keep-post-photo-1.xhtml",
      "keep-post-caption-1.xhtml",
    ]);
    expect(chapters.map((chapter) => chapter.excludeFromToc)).toEqual([
      false,
      true,
      true,
      false,
      true,
    ]);
    expect(chapters.map((chapter) => chapter.properties)).toEqual([
      "page-spread-left",
      "page-spread-right",
      "page-spread-left",
      "page-spread-left",
      "page-spread-right",
    ]);
    expect(chapters[0]?.data).toContain(`file://${path.join(tempDir, "carousel-1_1.jpg")}`);
    expect(chapters[0]?.data).toContain('alt="Post 1: 2026/09/01 の写真（1/2）"');
    expect(chapters[1]?.data).toContain(`file://${path.join(tempDir, "carousel-1_2.jpg")}`);
    expect(chapters[1]?.data).toContain('alt="Post 1: 2026/09/01 の写真（2/2）"');
    expect(chapters[2]?.data).toContain('<p class="caption">旅の思い出アルバム</p>');
    expect(chapters[3]?.title).toBe("Post 2: 2026/09/03");
    expect(requestedUrls).toHaveLength(3);
    expect(requestedUrls).not.toContain("https://cdn.example.com/c2.jpg");
    expect(requestedUrls).not.toContain("https://cdn.example.com/e1.jpg");
  });

  it("長文キャプションを持つ投稿は複数キャプションページへ自動分割され、先頭写真のみ目次掲載・最終ページのみ元投稿リンクを含む", async () => {
    const longCaption = "写真集の長文キャプションテスト文章です。".repeat(80);
    const chapters = await prepareChapters({
      items: [
        {
          id: "long-post",
          caption: longCaption,
          media_url: "https://cdn.example.com/long.jpg",
          permalink: "https://instagram.com/p/long",
          timestamp: "2026-09-01T00:00:00.000Z",
        },
      ],
      sortOrder: "asc",
      timeZone: "UTC",
      outputDir: tempDir,
    });

    expect(chapters.length).toBeGreaterThanOrEqual(4);
    expect(chapters[0]?.filename).toBe("long-post-photo-1.xhtml");
    expect(chapters[0]?.excludeFromToc).toBe(false);
    expect(chapters[1]?.filename).toBe("long-post-caption-1.xhtml");
    expect(chapters[1]?.data).toContain("<h1");
    expect(chapters[1]?.data).not.toContain("post-link");
    expect(chapters.at(-1)?.data).not.toContain("<h1");
    expect(chapters.at(-1)?.data).toContain("https://instagram.com/p/long");
    expect(chapters.filter((chapter) => !chapter.excludeFromToc)).toHaveLength(1);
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
    let totalCalls = 0;

    mswServer.use(
      http.get("https://cdn.example.com/*", async () => {
        totalCalls += 1;
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await mswDelay(15);
        inFlight -= 1;
        return createImageResponse(sampleImageBytes);
      }),
    );

    const chapters = await prepareChapters({
      items: manyItems,
      sortOrder: "asc",
      outputDir: tempDir,
    });

    expect(INSTAGRAM_MEDIA_FETCH_CONCURRENCY).toBe(5);
    expect(maxInFlight).toBe(INSTAGRAM_MEDIA_FETCH_CONCURRENCY);
    expect(chapters).toHaveLength(24);
    expect(totalCalls).toBe(12);
  });

  it("ダウンロード完了順が前後してもソート順どおりにページ順序を維持する", async () => {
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

    mswServer.use(
      http.get("https://cdn.example.com/*", async ({ request }) => {
        await delay(delayByUrl[request.url] ?? 0);
        completedUrls.push(request.url);
        return createImageResponse(sampleImageBytes);
      }),
    );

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
    const tocChapters = chapters.filter((chapter) => !chapter.excludeFromToc);
    expect(tocChapters.map((chapter) => chapter.filename)).toEqual([
      "post-1-photo-1.xhtml",
      "post-2-photo-1.xhtml",
      "post-3-photo-1.xhtml",
      "post-4-photo-1.xhtml",
    ]);
    expect(tocChapters.map((chapter) => chapter.title)).toEqual([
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

    mswServer.use(
      http.get("https://cdn.example.com/*", async ({ request }) => {
        await delay(delayByUrl[request.url] ?? 0);
        completedUrls.push(request.url);
        return createImageResponse(sampleImageBytes);
      }),
    );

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
      "carousel-a-photo-1.xhtml",
      "carousel-a-photo-2.xhtml",
      "carousel-a-photo-3.xhtml",
      "carousel-a-caption-1.xhtml",
      "single-b-photo-1.xhtml",
      "single-b-caption-1.xhtml",
    ]);
    expect(chapters[0]?.data).toContain("carousel-a_1.jpg");
    expect(chapters[1]?.data).toContain("carousel-a_2.jpg");
    expect(chapters[2]?.data).toContain("carousel-a_3.jpg");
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

    mswServer.use(
      http.get("https://cdn.example.com/*", async ({ request }) => {
        startedUrls.push(request.url);
        if (request.url === "https://cdn.example.com/post-2.jpg") {
          await delay(5);
          return HttpResponse.text("error", { status: 500 });
        }
        await delay(30);
        return createImageResponse(sampleImageBytes);
      }),
    );

    await expect(
      prepareChapters({
        items: manyItems,
        sortOrder: "asc",
        outputDir: tempDir,
      }),
    ).rejects.toThrow("画像の取得に失敗しました: 500");

    expect(startedUrls.length).toBeLessThanOrEqual(INSTAGRAM_MEDIA_FETCH_CONCURRENCY);
  });

  it("画像最適化がフォールバックした場合でも width/height 省略で写真ページ生成を継続する", async () => {
    const invalidBytes = Buffer.from("not-an-image-buffer");
    mswServer.use(http.get("https://cdn.example.com/*", () => createImageResponse(invalidBytes)));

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

    expect(chapters).toHaveLength(2);
    expect(chapters[0]?.data).toContain(
      `<img class="photo-image" src="file://${path.join(tempDir, "fallback-post.jpg")}" alt="Post 1: 2026/09/01 の写真"/>`,
    );
    expect(chapters[0]?.data).not.toContain("width=");
    expect(chapters[0]?.data).not.toContain("height=");
  });
});
