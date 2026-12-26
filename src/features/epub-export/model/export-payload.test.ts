import { describe, expect, it } from "vitest";
import type { FeedFilter } from "@/lib/client/instagram";
import type { EpubCustomSettings, FeedPostItem } from "@/types/ui";
import {
  applyUsernameDefaultsToSettings,
  buildEpubExportPayload,
  createDemoEpubSettings,
  createInitialEpubSettings,
  DEFAULT_BOOK_TITLE,
  resolveExportFilename,
  resolveRecommendedBookTitle,
} from "./export-payload";

/** ペイロード組み立て検証で共通利用する正規化済みフィルター条件 */
const baseFilter: FeedFilter = {
  hashtag: "京都カフェ",
  startDate: "2026-09-01",
  endDate: "2026-09-30",
  maxCount: 100,
  sortOrder: "asc",
};

/** 並び替えやカルーセル子選択・UI専用フィールド除外を検証するための選択済み投稿サンプル */
const sampleSelectedPosts: FeedPostItem[] = [
  {
    id: "post-new",
    media_type: "CAROUSEL_ALBUM",
    media_url: "https://example.com/c1.jpg",
    permalink: "https://instagram.com/p/new",
    caption: "新しいカルーセル投稿",
    timestamp: "2026-09-20T10:00:00Z",
    like_count: 99,
    comments_count: 12,
    selected: true,
    selectedChildIds: ["c1", "c3"],
    children: {
      data: [
        { id: "c1", media_type: "IMAGE", media_url: "https://example.com/c1.jpg" },
        { id: "c2", media_type: "IMAGE", media_url: "https://example.com/c2.jpg" },
        { id: "c3", media_type: "IMAGE", media_url: "https://example.com/c3.jpg" },
      ],
    },
  },
  {
    id: "post-old",
    media_type: "IMAGE",
    media_url: "https://example.com/old.jpg",
    permalink: "https://instagram.com/p/old",
    caption: "古い単一投稿",
    timestamp: "2026-09-10T10:00:00Z",
    like_count: 42,
    selected: true,
  },
];

/** タイトル前後空白や未定義オプショナル項目を含む装丁設定サンプル */
const baseSettings: EpubCustomSettings = {
  title: "  旅の記録  ",
  subtitle: "2026 秋",
  author: "@alice",
  coverTheme: "slate",
  sortOrder: "asc",
  chapterTitleTemplate: "  Day {N}: {YYYY/MM/DD}  ",
  contact: undefined,
  instagramUrl: undefined,
};

describe("EPUB 装丁設定とペイロード組み立て (export-payload)", () => {
  it("初期設定とデモ設定がそれぞれ既定値で生成されること", () => {
    expect(createInitialEpubSettings()).toEqual({
      title: DEFAULT_BOOK_TITLE,
      subtitle: "",
      author: "",
      coverTheme: "navy",
      coverMode: "theme",
      sortOrder: "asc",
      chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
      contact: "",
      instagramUrl: "",
      preface: "",
      afterword: "",
      authorIntroduction: "",
    });

    expect(createDemoEpubSettings("demo_100days")).toEqual({
      title: "100日チャレンジの記録",
      subtitle: "100日チャレンジの振り返り",
      author: "@demo_100days",
      contact: "",
      instagramUrl: "https://www.instagram.com/demo_100days/",
      coverTheme: "navy",
      coverMode: "theme",
      sortOrder: "asc",
      chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
      preface: "",
      afterword: "",
      authorIntroduction: "",
    });
  });

  describe("推奨タイトルの解決 (resolveRecommendedBookTitle)", () => {
    it.each([
      { label: "ユーザー名あり", username: "alice", expected: "@aliceの投稿記録" },
      { label: "空文字", username: "", expected: DEFAULT_BOOK_TITLE },
    ])("$label の場合に $expected を返すこと", ({ username, expected }) => {
      expect(resolveRecommendedBookTitle(username)).toBe(expected);
    });
  });

  describe("ユーザー名の自動補完 (applyUsernameDefaultsToSettings)", () => {
    it.each([
      {
        label: "初期設定へログインユーザー名を補完する場合",
        current: createInitialEpubSettings(),
        username: "alice",
        expectSameRef: false,
        expected: {
          title: "@aliceの投稿記録",
          author: "@alice",
          instagramUrl: "https://instagram.com/alice",
        },
      },
      {
        label: "デモ設定済みでタイトル・著者・URL が入力済みの場合（上書きしない）",
        current: createDemoEpubSettings("demo_100days"),
        username: "demo_100days",
        expectSameRef: true,
        expected: {
          title: "100日チャレンジの記録",
          author: "@demo_100days",
          instagramUrl: "https://www.instagram.com/demo_100days/",
        },
      },
      {
        label: "ユーザーが独自タイトルを入力済みで著者と URL のみ空の場合",
        current: {
          ...createInitialEpubSettings(),
          title: "オリジナル写真集",
        },
        username: "bob",
        expectSameRef: false,
        expected: {
          title: "オリジナル写真集",
          author: "@bob",
          instagramUrl: "https://instagram.com/bob",
        },
      },
      {
        label: "ユーザー名が空で変更が不要な場合",
        current: createInitialEpubSettings(),
        username: "",
        expectSameRef: true,
        expected: {
          title: DEFAULT_BOOK_TITLE,
          author: "",
          instagramUrl: "",
        },
      },
    ])("$label に期待通り反映されること", ({ current, username, expectSameRef, expected }) => {
      const next = applyUsernameDefaultsToSettings(current, username);

      expect(next === current).toBe(expectSameRef);

      expect(next.title).toBe(expected.title);
      expect(next.author).toBe(expected.author);
      expect(next.instagramUrl).toBe(expected.instagramUrl);
    });
  });

  describe("ダウンロードファイル名の解決 (resolveExportFilename)", () => {
    it.each([
      { label: "デモモード", isDemoMode: true, expected: "instagram-feed-demo.epub" },
      { label: "通常ログインモード", isDemoMode: false, expected: "instagram-feed.epub" },
    ])("$label の場合に $expected を返すこと", ({ isDemoMode, expected }) => {
      expect(resolveExportFilename(isDemoMode)).toBe(expected);
    });
  });

  describe("EPUB リクエストペイロード組み立て (buildEpubExportPayload)", () => {
    it.each([
      {
        label: "昇順 (asc)",
        sortOrder: "asc" as const,
      },
      {
        label: "降順 (desc)",
        sortOrder: "desc" as const,
      },
    ])(
      "$label の場合にタイトルのトリム・選択ID・カルーセル選択が統一スキーマで組み立てられ、demoMode や items を含まないこと",
      ({ sortOrder }) => {
        const payload = buildEpubExportPayload({
          filter: { ...baseFilter, sortOrder },
          settings: { ...baseSettings, sortOrder },
          selectedPosts: sampleSelectedPosts,
          timeZone: "Asia/Tokyo",
        });

        expect(payload.metadata).toEqual({
          title: "旅の記録",
          subtitle: "2026 秋",
          author: "@alice",
          contact: "",
          instagramUrl: "",
          coverTheme: "slate",
        });
        expect(payload.coverTheme).toBe("slate");
        expect(payload.sortOrder).toBe(sortOrder);
        expect(payload.chapterTitleTemplate).toBe("Day {N}: {YYYY/MM/DD}");
        expect(payload.timeZone).toBe("Asia/Tokyo");
        expect(payload.selectedMediaIds).toEqual(["post-new", "post-old"]);
        expect(payload.selectedCarouselChildren).toEqual({
          "post-new": ["c1", "c3"],
        });
        expect("demoMode" in payload).toBe(false);
        expect("items" in payload).toBe(false);
      },
    );

    it("カルーセル個別選択がない場合は selectedCarouselChildren プロパティを含めないこと", () => {
      const payload = buildEpubExportPayload({
        filter: baseFilter,
        settings: baseSettings,
        selectedPosts: [sampleSelectedPosts[1]],
      });

      expect("selectedCarouselChildren" in payload).toBe(false);
    });

    it("カスタム表紙モード時のみ coverImageDataUrl を含め、非空の前付け・後付けテキストを metadata に含めること", () => {
      const sampleDataUrl = "data:image/jpeg;base64,/9j/4AAQ";
      const customPayload = buildEpubExportPayload({
        filter: baseFilter,
        settings: {
          ...baseSettings,
          coverMode: "custom",
          coverImageDataUrl: sampleDataUrl,
          preface: "まえがき本文",
          afterword: "   ",
          authorIntroduction: "著者紹介文",
        },
        selectedPosts: [sampleSelectedPosts[1]],
      });

      expect(customPayload.coverImageDataUrl).toBe(sampleDataUrl);
      expect(customPayload.metadata.preface).toBe("まえがき本文");
      expect("afterword" in customPayload.metadata).toBe(false);
      expect(customPayload.metadata.authorIntroduction).toBe("著者紹介文");

      const themePayload = buildEpubExportPayload({
        filter: baseFilter,
        settings: {
          ...baseSettings,
          coverMode: "theme",
          coverImageDataUrl: sampleDataUrl,
        },
        selectedPosts: [sampleSelectedPosts[1]],
      });
      expect("coverImageDataUrl" in themePayload).toBe(false);
    });
  });
});
