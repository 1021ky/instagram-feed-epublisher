/**
 * @file EPUB 生成 Composition Root（通常・デモ別の依存配線）の単体・結合テスト。
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readEpubEntries } from "@/__fixtures__/epub-zip";
import type { InstagramMedia } from "@/lib/instagram";
import type { NormalizedEpubRequest } from "./epub-request.schema";
import { EpubRequestValidationError } from "./epub-request.schema";

vi.mock("@/lib/instagram/internal/graph-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/instagram/internal/graph-client")>();
  return {
    ...actual,
    fetchGraphMedia: vi.fn(),
  };
});

import { fetchGraphMedia, InstagramGraphApiError } from "@/lib/instagram/internal/graph-client";
import { generateDemoEpub, generateFeedEpub } from "./composition";

/** 元の fetch 実装（テスト後に確実に復元する） */
const originalFetch = globalThis.fetch;

/** テスト用の実サンプル画像パス */
const sampleImagePath = path.resolve(
  process.cwd(),
  "src/__fixtures__/images/feed_img_sample01.png",
);

/** 通常 EPUB 生成テストで使用する Instagram Graph API 応答フィクスチャ */
const mockGraphPosts: InstagramMedia[] = [
  {
    id: "feed-1",
    caption: "通常投稿 1 #travel",
    media_type: "IMAGE",
    media_url: "https://cdn.example.com/feed-1.jpg",
    permalink: "https://instagram.com/p/feed-1",
    timestamp: "2026-09-01T00:00:00.000Z",
  },
  {
    id: "feed-2",
    caption: "通常投稿 2 #travel",
    media_type: "IMAGE",
    media_url: "https://cdn.example.com/feed-2.jpg",
    permalink: "https://instagram.com/p/feed-2",
    timestamp: "2026-09-02T00:00:00.000Z",
  },
];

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

/**
 * 検証用の正規化済み EPUB リクエストを生成します。
 */
function createNormalizedRequest(
  overrides: Partial<NormalizedEpubRequest> = {},
): NormalizedEpubRequest {
  return {
    filter: { maxCount: 10 },
    metadata: {
      title: "Composition Test Book",
      author: "@tester",
      contact: "",
      instagramUrl: "https://instagram.com/tester",
      coverTheme: "navy",
    },
    coverTheme: "navy",
    sortOrder: "asc",
    chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
    timeZone: "UTC",
    ...overrides,
  };
}

describe("EPUB 生成 Composition Root (generateFeedEpub / generateDemoEpub)", () => {
  describe("通常フィード用 EPUB 生成配線 (generateFeedEpub)", () => {
    let sampleImageBytes: Buffer;

    beforeAll(async () => {
      sampleImageBytes = await readFile(sampleImagePath);
    });

    beforeEach(() => {
      vi.clearAllMocks();
      vi.mocked(fetchGraphMedia).mockResolvedValue(mockGraphPosts);
      globalThis.fetch = vi
        .fn()
        .mockImplementation(async () => createImageResponse(sampleImageBytes));
    });

    afterEach(() => {
      globalThis.fetch = originalFetch;
      vi.restoreAllMocks();
    });

    it("アクセストークンとフィルタ条件を fetchGraphMedia へ配線し、選択投稿の EPUB を返すこと", async () => {
      const payload = createNormalizedRequest({
        filter: { hashtag: "#travel", maxCount: 20 },
        selectedMediaIds: ["feed-2"],
      });

      const { buffer, itemCount } = await generateFeedEpub("test-access-token", payload);

      expect(fetchGraphMedia).toHaveBeenCalledWith("test-access-token", {
        filter: payload.filter,
      });
      expect(itemCount).toBe(1);
      const entries = readEpubEntries(buffer);
      expect(entries.get("mimetype")?.toString("utf8")).toBe("application/epub+zip");
      expect(entries.has("OEBPS/feed-2-photo-1.xhtml")).toBe(true);
      expect(entries.has("OEBPS/feed-2-caption-1.xhtml")).toBe(true);
      expect(entries.has("OEBPS/feed-1-photo-1.xhtml")).toBe(false);
    });

    it("fetchGraphMedia が InstagramGraphApiError を送出した場合にそのまま伝播すること", async () => {
      vi.mocked(fetchGraphMedia).mockRejectedValueOnce(
        new InstagramGraphApiError({
          message: "Token expired",
          status: 400,
          kind: "auth",
        }),
      );

      await expect(generateFeedEpub("expired-token", createNormalizedRequest())).rejects.toThrow(
        InstagramGraphApiError,
      );
    });
  });

  describe("デモ用 EPUB 生成配線 (generateDemoEpub)", () => {
    afterEach(() => {
      globalThis.fetch = originalFetch;
      vi.restoreAllMocks();
    });

    it.each([
      {
        label: "selectedMediaIds で指定したデモ投稿のみ抽出",
        overrides: {
          filter: { maxCount: 10 },
          selectedMediaIds: ["demo-001", "demo-002"],
        },
        expectedCount: 2,
        presentChapters: [
          "OEBPS/demo-001-photo-1.xhtml",
          "OEBPS/demo-001-caption-1.xhtml",
          "OEBPS/demo-002-photo-1.xhtml",
          "OEBPS/demo-002-caption-1.xhtml",
        ],
        absentChapters: ["OEBPS/demo-003-photo-1.xhtml"],
      },
      {
        label: "excludedMediaIds で対象デモ投稿を除外",
        overrides: {
          filter: { maxCount: 3 },
          excludedMediaIds: ["demo-002"],
        },
        expectedCount: 2,
        presentChapters: [
          "OEBPS/demo-001-photo-1.xhtml",
          "OEBPS/demo-001-caption-1.xhtml",
          "OEBPS/demo-003-photo-1.xhtml",
          "OEBPS/demo-003-caption-1.xhtml",
        ],
        absentChapters: ["OEBPS/demo-002-photo-1.xhtml"],
      },
    ])(
      "サーバー側デモデータ正本に対して $label した有効な EPUB を返すこと",
      async ({ overrides, expectedCount, presentChapters, absentChapters }) => {
        const { buffer, itemCount } = await generateDemoEpub(createNormalizedRequest(overrides));

        expect(itemCount).toBe(expectedCount);
        const entries = readEpubEntries(buffer);
        expect(entries.get("mimetype")?.toString("utf8")).toBe("application/epub+zip");
        for (const chapter of presentChapters) {
          expect(entries.has(chapter)).toBe(true);
        }
        for (const chapter of absentChapters) {
          expect(entries.has(chapter)).toBe(false);
        }
      },
    );

    it.each([
      {
        label: "一致しないハッシュタグ指定",
        overrides: { filter: { hashtag: "#nonexistent-demo-tag", maxCount: 10 } },
      },
      {
        label: "存在しないデモ投稿 ID の選択指定",
        overrides: { filter: { maxCount: 10 }, selectedMediaIds: ["unknown-demo-id"] },
      },
    ])(
      "デモデータの絞り込み・選択結果が 0 件 ($label) の場合に EpubRequestValidationError を送出すること",
      async ({ overrides }) => {
        const fetchSpy = vi.fn();
        globalThis.fetch = fetchSpy;

        await expect(generateDemoEpub(createNormalizedRequest(overrides))).rejects.toThrow(
          EpubRequestValidationError,
        );
        expect(fetchSpy).not.toHaveBeenCalled();
      },
    );
  });
});
