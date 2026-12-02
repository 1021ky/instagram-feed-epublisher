/**
 * @file EPUB生成アプリケーションサービスの単体・結合テスト。
 */
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readEpubEntries } from "@/__fixtures__/epub-zip";
import { sampleDemoFeedData } from "@/lib/demo/sampleData";
import {
  generateDemoEpub,
  generateFeedEpub,
  renderEpubToBuffer,
  resolveAllowedDemoItems,
  selectMediaItems,
} from "@/lib/epub/epub-generation-service";
import { EpubRequestValidationError } from "@/lib/epub/epub-request.schema";
import { fetchGraphMedia } from "@/lib/instagram/graph-client";
import type { InstagramMedia } from "@/lib/instagram/types";

vi.mock("@/lib/instagram/graph-client", () => ({
  fetchGraphMedia: vi.fn(),
}));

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
  ])("$label", ({ selectedMediaIds, excludedMediaIds, expectedIds }) => {
    const result = selectMediaItems(samplePosts, selectedMediaIds, excludedMediaIds);
    expect(result.map((item) => item.id)).toEqual(expectedIds);
  });
});

describe("一時ディレクトリ管理付き EPUB 生成 (renderEpubToBuffer)", () => {
  let sampleImageBytes: Buffer;

  beforeEach(async () => {
    vi.clearAllMocks();
    sampleImageBytes = await readFile(sampleImagePath);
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
      tempPrefix,
    );

    const entries = readEpubEntries(result);
    expect(entries.get("mimetype")?.toString("utf8")).toBe("application/epub+zip");
    expect(entries.has("OEBPS/1.xhtml")).toBe(true);
    expect(entries.has("OEBPS/2.xhtml")).toBe(true);

    const remainingDirs = (await readdir(os.tmpdir())).filter((name) =>
      name.startsWith(tempPrefix),
    );
    expect(remainingDirs).toEqual([]);
  });

  it("画像取得に失敗した場合でも一時ディレクトリを確実に削除すること", async () => {
    const tempPrefix = `epub-svc-err-${randomUUID()}-`;
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 } as Response);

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
        tempPrefix,
      ),
    ).rejects.toThrow("画像の取得に失敗しました: 500");

    const remainingDirs = (await readdir(os.tmpdir())).filter((name) =>
      name.startsWith(tempPrefix),
    );
    expect(remainingDirs).toEqual([]);
  });
});

describe("フィードEPUB生成オーケストレーション (generateFeedEpub)", () => {
  let sampleImageBytes: Buffer;

  beforeEach(async () => {
    vi.clearAllMocks();
    sampleImageBytes = await readFile(sampleImagePath);
    globalThis.fetch = vi
      .fn()
      .mockImplementation(async () => createImageResponse(sampleImageBytes));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("対象投稿が 0 件になった場合に EpubRequestValidationError を送出すること", async () => {
    vi.mocked(fetchGraphMedia).mockResolvedValueOnce(samplePosts);

    await expect(
      generateFeedEpub({
        accessToken: "token",
        payload: {
          filter: { hashtag: "#nonexistent", maxCount: 10 },
          metadata: {
            title: "Book",
            author: "",
            contact: "",
            instagramUrl: "",
            coverTheme: "navy",
          },
          coverTheme: "navy",
          sortOrder: "desc",
          chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
          timeZone: "UTC",
        },
      }),
    ).rejects.toThrow(EpubRequestValidationError);

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("フィルタ適用と選択投稿から有効な EPUB Buffer と収録件数を返すこと", async () => {
    vi.mocked(fetchGraphMedia).mockResolvedValueOnce(samplePosts);

    const { buffer, itemCount } = await generateFeedEpub({
      accessToken: "token",
      payload: {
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
        selectedMediaIds: ["2"],
      },
    });

    expect(itemCount).toBe(1);
    const entries = readEpubEntries(buffer);
    expect(entries.has("OEBPS/2.xhtml")).toBe(true);
    expect(entries.has("OEBPS/1.xhtml")).toBe(false);
  });
});

describe("デモ用EPUB生成サービス (resolveAllowedDemoItems / generateDemoEpub)", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("同梱サンプルと一致するデモ投稿のみを正本データとして許可すること", () => {
    const allowed = resolveAllowedDemoItems(sampleDemoFeedData.posts.slice(0, 2));
    expect(allowed).toEqual(sampleDemoFeedData.posts.slice(0, 2));
  });

  it.each([
    {
      label: "存在しない ID",
      item: {
        ...sampleDemoFeedData.posts[0],
        id: "unknown-demo-id",
      },
    },
    {
      label: "media_url の改ざん",
      item: {
        ...sampleDemoFeedData.posts[0],
        media_url: "https://evil.example.com/fake.jpg",
      },
    },
    {
      label: "caption の改ざん",
      item: {
        ...sampleDemoFeedData.posts[0],
        caption: "改ざんされたキャプション",
      },
    },
  ])("不正なデモデータ ($label) で EpubRequestValidationError を送出すること", ({ item }) => {
    expect(() => resolveAllowedDemoItems([item])).toThrow(EpubRequestValidationError);
    expect(() => resolveAllowedDemoItems([item])).toThrow("許可されていないデモデータです。");
  });

  it("generateDemoEpub が許可済みデモ投稿から有効な EPUB Buffer と収録件数を返すこと", async () => {
    const { buffer, itemCount } = await generateDemoEpub({
      filter: { maxCount: 2 },
      items: sampleDemoFeedData.posts.slice(0, 2),
      metadata: {
        title: "Demo Service Book",
        author: "@demo",
        contact: "",
        instagramUrl: "https://instagram.com/demo",
        coverTheme: "purple",
      },
      coverTheme: "purple",
      sortOrder: "asc",
      chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
      timeZone: "UTC",
    });

    expect(itemCount).toBe(2);
    const entries = readEpubEntries(buffer);
    expect(entries.get("mimetype")?.toString("utf8")).toBe("application/epub+zip");
    expect(entries.has("OEBPS/demo-001.xhtml")).toBe(true);
    expect(entries.has("OEBPS/demo-002.xhtml")).toBe(true);
  });

  it("generateDemoEpub が絞り込み結果 0 件時に EpubRequestValidationError を送出すること", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;

    await expect(
      generateDemoEpub({
        filter: { hashtag: "#nonexistent-demo-tag", maxCount: 10 },
        metadata: {
          title: "Demo Book",
          author: "",
          contact: "",
          instagramUrl: "",
          coverTheme: "navy",
        },
        coverTheme: "navy",
        sortOrder: "desc",
        chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
        timeZone: "UTC",
      }),
    ).rejects.toThrow(EpubRequestValidationError);

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
