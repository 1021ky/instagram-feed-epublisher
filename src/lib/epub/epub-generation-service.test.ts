/**
 * @file EPUB生成アプリケーションサービスの単体・結合テスト。
 */
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readEpubEntries } from "@/__fixtures__/epub-zip";
import type { InstagramMedia } from "@/lib/instagram";
import { fetchMediaBinaries } from "@/lib/instagram/index.server";
import { generateEpub, renderEpubToBuffer, selectMediaItems } from "./epub-generation-service";
import { EpubRequestValidationError, type NormalizedEpubRequest } from "./epub-request.schema";

/** 元の fetch 実装（テスト後に確実に復元する） */
const originalFetch = globalThis.fetch;

/** テスト用の実サンプル画像パス */
const sampleImagePath = path.resolve(
  process.cwd(),
  "src/__fixtures__/images/feed_img_sample01.png",
);

/** 投稿選択・EPUB生成テスト用の基本投稿一覧フィクスチャ */
const samplePosts: InstagramMedia[] = [
  {
    id: "1",
    caption: "1件目の投稿 #test",
    media_url: "https://cdn.example.com/1.jpg",
    permalink: "https://instagram.com/p/1",
    timestamp: "2026-09-01T00:00:00.000Z",
  },
  {
    id: "2",
    caption: "2件目の投稿 #test",
    media_url: "https://cdn.example.com/2.jpg",
    permalink: "https://instagram.com/p/2",
    timestamp: "2026-09-02T00:00:00.000Z",
  },
];

/** `generateEpub` の検証で共通利用する正規化済みリクエストのベースフィクスチャ */
const baseNormalizedPayload: NormalizedEpubRequest = {
  filter: { hashtag: "#test", maxCount: 10 },
  metadata: {
    title: "Filtered Book",
    author: "Author",
    contact: "",
    instagramUrl: "",
    coverTheme: "ivory",
  },
  coverTheme: "ivory",
  sortOrder: "asc",
  chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
  timeZone: "UTC",
};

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

/** テスト間で共有する読み取り専用のサンプル画像バイナリ */
let sampleImageBytes: Buffer;

beforeAll(async () => {
  sampleImageBytes = await readFile(sampleImagePath);
});

describe("投稿選択抽出 (selectMediaItems)", () => {
  it.each([
    {
      label: "両方未指定時は全件を返す",
      selectedMediaIds: undefined,
      excludedMediaIds: undefined,
      expectedIds: ["1", "2"],
    },
    {
      label: "selectedMediaIds 指定時は一致する投稿のみ返す",
      selectedMediaIds: ["2"],
      excludedMediaIds: undefined,
      expectedIds: ["2"],
    },
    {
      label: "excludedMediaIds 指定時は該当投稿を除外する",
      selectedMediaIds: undefined,
      excludedMediaIds: ["1"],
      expectedIds: ["2"],
    },
  ])("投稿選択抽出の条件: $label", ({ selectedMediaIds, excludedMediaIds, expectedIds }) => {
    const result = selectMediaItems(samplePosts, selectedMediaIds, excludedMediaIds);
    expect(result.map((item) => item.id)).toEqual(expectedIds);
  });
});

describe("一時ディレクトリ管理付き EPUB 生成 (renderEpubToBuffer)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi
      .fn()
      .mockImplementation(async () => createImageResponse(sampleImageBytes));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("正常終了時に有効な EPUB Buffer を返し、一時ディレクトリを残さず削除すること", async () => {
    const tempPrefix = `epub-svc-ok-${randomUUID()}-`;

    const result = await renderEpubToBuffer(
      {
        items: samplePosts,
        metadata: {
          title: "Service Test Book",
          author: "Author",
          contact: "",
          instagramUrl: "https://instagram.com/author",
        },
        sortOrder: "asc",
      },
      { tempPrefix, fetchMediaBinaries },
    );

    const entries = readEpubEntries(result);
    expect(entries.get("mimetype")?.toString("utf8")).toBe("application/epub+zip");
    expect(entries.has("OEBPS/1-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/1-caption-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/2-photo-1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/2-caption-1.xhtml")).toBe(true);

    const remainingDirs = (await readdir(os.tmpdir())).filter((name) =>
      name.startsWith(tempPrefix),
    );
    expect(remainingDirs).toEqual([]);
  });

  it("画像取得に失敗した場合でも一時ディレクトリを確実に削除すること", async () => {
    const tempPrefix = `epub-svc-err-${randomUUID()}-`;
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 });

    await expect(
      renderEpubToBuffer(
        {
          items: samplePosts,
          metadata: {
            title: "Book",
            author: "Author",
            contact: "",
            instagramUrl: "",
          },
        },
        { tempPrefix, fetchMediaBinaries },
      ),
    ).rejects.toThrow("画像の取得に失敗しました: 500");

    const remainingDirs = (await readdir(os.tmpdir())).filter((name) =>
      name.startsWith(tempPrefix),
    );
    expect(remainingDirs).toEqual([]);
  });
});

describe("依存注入による共通 EPUB 生成パイプライン (generateEpub)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi
      .fn()
      .mockImplementation(async () => createImageResponse(sampleImageBytes));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it.each([
    {
      label: "selectedMediaIds で 1 件のみ抽出",
      payload: { ...baseNormalizedPayload, selectedMediaIds: ["2"] },
      expectedCount: 1,
      presentChapter: "OEBPS/2-photo-1.xhtml",
      absentChapter: "OEBPS/1-photo-1.xhtml",
    },
    {
      label: "excludedMediaIds で 1 件を除外",
      payload: { ...baseNormalizedPayload, excludedMediaIds: ["2"] },
      expectedCount: 1,
      presentChapter: "OEBPS/1-photo-1.xhtml",
      absentChapter: "OEBPS/2-photo-1.xhtml",
    },
  ])(
    "注入された fetchItems の結果へフィルタと選択条件 ($label) を適用して EPUB Buffer を返すこと",
    async ({ payload, expectedCount, presentChapter, absentChapter }) => {
      const tempPrefix = `epub-di-ok-${randomUUID()}-`;
      const fetchItems = vi.fn().mockResolvedValueOnce(samplePosts);
      const fetchMedia = vi.fn(fetchMediaBinaries);

      const { buffer, itemCount } = await generateEpub(payload, {
        fetchItems,
        fetchMediaBinaries: fetchMedia,
        tempPrefix,
      });

      expect(fetchItems).toHaveBeenCalledWith(payload.filter);
      expect(fetchMedia).toHaveBeenCalledTimes(1);
      expect(itemCount).toBe(expectedCount);
      const entries = readEpubEntries(buffer);
      expect(entries.get("mimetype")?.toString("utf8")).toBe("application/epub+zip");
      expect(entries.has(presentChapter)).toBe(true);
      expect(entries.has(absentChapter)).toBe(false);

      const remainingDirs = (await readdir(os.tmpdir())).filter((name) =>
        name.startsWith(tempPrefix),
      );
      expect(remainingDirs).toEqual([]);
    },
  );

  it.each([
    {
      label: "ハッシュタグ条件に一致する投稿が 0 件",
      payload: {
        ...baseNormalizedPayload,
        filter: { hashtag: "#nonexistent", maxCount: 10 },
      },
    },
    {
      label: "selectedMediaIds に一致する投稿が 0 件",
      payload: {
        ...baseNormalizedPayload,
        selectedMediaIds: ["nonexistent-id"],
      },
    },
  ])(
    "絞り込み後の対象投稿が 0 件 ($label) の場合に EpubRequestValidationError を送出すること",
    async ({ payload }) => {
      const fetchItems = vi.fn().mockResolvedValueOnce(samplePosts);

      await expect(
        generateEpub(payload, {
          fetchItems,
          fetchMediaBinaries,
          tempPrefix: "epub-di-empty-",
        }),
      ).rejects.toThrow(EpubRequestValidationError);

      expect(globalThis.fetch).not.toHaveBeenCalled();
    },
  );

  it("注入された fetchItems が例外を送出した場合にそのまま伝播すること", async () => {
    const fetchItems = vi.fn().mockRejectedValueOnce(new Error("Upstream fetch failed"));

    await expect(
      generateEpub(baseNormalizedPayload, {
        fetchItems,
        fetchMediaBinaries,
        tempPrefix: "epub-di-fail-",
      }),
    ).rejects.toThrow("Upstream fetch failed");

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
