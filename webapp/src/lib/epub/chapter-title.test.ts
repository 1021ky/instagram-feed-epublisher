import { describe, expect, it } from "vitest";
import type { InstagramMedia } from "@/lib/instagram/types";
import {
  buildChapterTitleMap,
  DEFAULT_CHAPTER_TITLE_TEMPLATE,
  hasChapterTitlePlaceholder,
  resolveChapterTitle,
} from "./chapter-title";

/** 単一画像投稿の基本テストデータ */
const sampleImagePost: InstagramMedia = {
  id: "post-1",
  media_type: "IMAGE",
  media_url: "https://example.com/1.jpg",
  permalink: "https://instagram.com/p/1",
  caption: "1件目の投稿",
  timestamp: "2026-09-01T16:00:00.000Z",
};

/** 複数枚の画像を持つカルーセル投稿のテストデータ */
const sampleCarouselPost: InstagramMedia = {
  id: "post-2",
  media_type: "CAROUSEL_ALBUM",
  media_url: "https://example.com/c1.jpg",
  permalink: "https://instagram.com/p/2",
  caption: "2件目のカルーセル",
  timestamp: "2026-09-02T10:00:00.000Z",
  children: {
    data: [
      { id: "c1", media_type: "IMAGE", media_url: "https://example.com/c1.jpg" },
      { id: "c2", media_type: "IMAGE", media_url: "https://example.com/c2.jpg" },
    ],
  },
};

/** 3件目の単一画像投稿テストデータ */
const sampleThirdPost: InstagramMedia = {
  id: "post-3",
  media_type: "IMAGE",
  media_url: "https://example.com/3.jpg",
  permalink: "https://instagram.com/p/3",
  caption: "3件目の投稿",
  timestamp: "2026-09-03T05:00:00.000Z",
};

describe("プレースホルダー含有判定 (hasChapterTitlePlaceholder)", () => {
  it.each([
    { label: "デフォルトテンプレート", template: DEFAULT_CHAPTER_TITLE_TEMPLATE, expected: true },
    { label: "{N} のみ含む", template: "Day {N}", expected: true },
    { label: "{YYYY/MM/DD} のみ含む", template: "{YYYY/MM/DD} の記録", expected: true },
    { label: "固定文字列のみ", template: "思い出の記録", expected: false },
    { label: "定義外のプレースホルダーのみ ({foo})", template: "Post {foo}", expected: false },
    { label: "小文字 {n} は対象外", template: "Post {n}", expected: false },
    { label: "空文字", template: "", expected: false },
  ])("$label の場合に $expected を返すこと", ({ template, expected }) => {
    expect(hasChapterTitlePlaceholder(template)).toBe(expected);
  });
});

describe("章タイトルテンプレート展開 (resolveChapterTitle)", () => {
  it.each([
    {
      label: "デフォルト形式で UTC を Asia/Tokyo へ変換して展開する",
      template: DEFAULT_CHAPTER_TITLE_TEMPLATE,
      index: 1,
      timestamp: "2026-09-01T16:00:00.000Z",
      timeZone: "Asia/Tokyo",
      expected: "Post 1: 2026/09/02",
    },
    {
      label: "同じプレースホルダーを複数回使用してもすべて展開する",
      template: "#{N} ({YYYY/MM/DD}) - No.{N} / {YYYY/MM/DD}",
      index: 12,
      timestamp: "2026-09-05T00:00:00.000Z",
      timeZone: "UTC",
      expected: "#12 (2026/09/05) - No.12 / 2026/09/05",
    },
    {
      label: "プレースホルダーの順序を入れ替えても展開する",
      template: "{YYYY/MM/DD} - Day {N}",
      index: 3,
      timestamp: "2026-09-05T00:00:00.000Z",
      timeZone: "UTC",
      expected: "2026/09/05 - Day 3",
    },
    {
      label: "固定文字列のみはそのまま返す",
      template: "思い出の記録",
      index: 4,
      timestamp: "2026-09-05T00:00:00.000Z",
      timeZone: "UTC",
      expected: "思い出の記録",
    },
    {
      label: "定義外のプレースホルダーや閉じカッコ抜けをそのまま出力する",
      template: "Post {N}: {foo} {bar",
      index: 2,
      timestamp: "2026-09-05T00:00:00.000Z",
      timeZone: "UTC",
      expected: "Post 2: {foo} {bar",
    },
    {
      label:
        "プロトタイプ関連キー ({__proto__}, {constructor}, {toString}) を展開せずそのまま出力する",
      template: "{__proto__} {constructor} {toString} {N}",
      index: 5,
      timestamp: "2026-09-05T00:00:00.000Z",
      timeZone: "UTC",
      expected: "{__proto__} {constructor} {toString} 5",
    },
    {
      label: "ドル記号の特殊置換パターン ($&, $$, $') をリテラルとして保持する",
      template: "Price $& $$ $' #{N}",
      index: 7,
      timestamp: "2026-09-05T00:00:00.000Z",
      timeZone: "UTC",
      expected: "Price $& $$ $' #7",
    },
    {
      label: "不正な timestamp は元の文字列のまま展開する",
      template: DEFAULT_CHAPTER_TITLE_TEMPLATE,
      index: 1,
      timestamp: "invalid-timestamp",
      timeZone: "Asia/Tokyo",
      expected: "Post 1: invalid-timestamp",
    },
  ])("$label こと", ({ template, index, timestamp, timeZone, expected }) => {
    expect(resolveChapterTitle(template, { index, timestamp, timeZone })).toBe(expected);
  });
});

describe("収録対象投稿の章タイトル採番マップ (buildChapterTitleMap)", () => {
  it("選択された投稿を配列順（EPUB 掲載順）に 1 から連番採番すること", () => {
    const map = buildChapterTitleMap([sampleThirdPost, sampleImagePost], {
      template: DEFAULT_CHAPTER_TITLE_TEMPLATE,
      timeZone: "UTC",
    });

    expect(map.get("post-3")).toEqual({ index: 1, title: "Post 1: 2026/09/03" });
    expect(map.get("post-1")).toEqual({ index: 2, title: "Post 2: 2026/09/01" });
    expect(map.size).toBe(2);
  });

  it("カルーセル投稿で子画像が 0 枚選択された場合は採番対象から除外して番号を詰めること", () => {
    const map = buildChapterTitleMap([sampleImagePost, sampleCarouselPost, sampleThirdPost], {
      template: DEFAULT_CHAPTER_TITLE_TEMPLATE,
      timeZone: "UTC",
      getSelectedChildIds: (item) => (item.id === "post-2" ? [] : undefined),
    });

    expect(map.get("post-1")).toEqual({ index: 1, title: "Post 1: 2026/09/01" });
    expect(map.has("post-2")).toBe(false);
    expect(map.get("post-3")).toEqual({ index: 2, title: "Post 2: 2026/09/03" });
    expect(map.size).toBe(2);
  });

  it("カルーセル投稿で 2 枚選択された場合も 1 投稿 = 1 連番として採番すること", () => {
    const map = buildChapterTitleMap([sampleImagePost, sampleCarouselPost, sampleThirdPost], {
      template: DEFAULT_CHAPTER_TITLE_TEMPLATE,
      timeZone: "UTC",
      getSelectedChildIds: (item) => (item.id === "post-2" ? ["c1", "c2"] : undefined),
    });

    expect(map.get("post-1")).toEqual({ index: 1, title: "Post 1: 2026/09/01" });
    expect(map.get("post-2")).toEqual({ index: 2, title: "Post 2: 2026/09/02" });
    expect(map.get("post-3")).toEqual({ index: 3, title: "Post 3: 2026/09/03" });
  });
});
