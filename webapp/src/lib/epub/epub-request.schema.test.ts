/**
 * @file EPUB生成リクエストスキーマと入力正規化パーサーの単体テスト。
 */
import { describe, expect, it } from "vitest";
import {
  EpubRequestValidationError,
  parseEpubDemoRequestPayload,
  parseEpubRequestPayload,
  validateChapterTitleTemplate,
  validateEpubTitle,
} from "@/lib/epub/epub-request.schema";

const validMetadata = {
  title: "My Book",
  author: "Author",
  contact: "contact@example.com",
  instagramUrl: "https://instagram.com/example",
};

describe("EPUB書籍タイトルの入力検証 (validateEpubTitle)", () => {
  it.each([
    { label: "通常タイトル", title: "100日チャレンジの記録", expected: null },
    { label: "前後空白ありの有効タイトル", title: "  My Book  ", expected: null },
    { label: "空文字", title: "", expected: "書籍タイトルを入力してください" },
    { label: "半角スペースのみ", title: "   ", expected: "書籍タイトルを入力してください" },
    {
      label: "全角スペース・タブのみ",
      title: "　\t\n",
      expected: "書籍タイトルを入力してください",
    },
  ])("タイトルが $label の場合に期待通りの検証結果を返すこと", ({ title, expected }) => {
    expect(validateEpubTitle(title)).toBe(expected);
  });
});

describe("EPUBページタイトルテンプレートの入力検証 (validateChapterTitleTemplate)", () => {
  it.each([
    { label: "デフォルト形式", template: "Post {N}: {YYYY/MM/DD}", expected: null },
    { label: "1文字の最小有効値", template: "A", expected: null },
    { label: "50文字の上限ちょうど", template: "あ".repeat(50), expected: null },
    { label: "前後空白込みでトリム後50文字", template: `  ${"a".repeat(50)}  `, expected: null },
    { label: "定義外プレースホルダー含む任意文字列", template: "記録 {foo}", expected: null },
    { label: "空文字", template: "", expected: "ページタイトルを入力してください" },
    { label: "半角スペースのみ", template: "   ", expected: "ページタイトルを入力してください" },
    {
      label: "全角スペース・タブ・改行のみ",
      template: "　\t\n",
      expected: "ページタイトルを入力してください",
    },
    {
      label: "51文字の上限超過",
      template: "あ".repeat(51),
      expected: "ページタイトルは50文字以内で入力してください",
    },
    {
      label: "途中に改行を含む",
      template: "Post {N}\n{YYYY/MM/DD}",
      expected: "ページタイトルに改行や制御文字は使用できません",
    },
    {
      label: "NUL制御文字を含む",
      template: "Post\u0000{N}",
      expected: "ページタイトルに改行や制御文字は使用できません",
    },
  ])("テンプレートが $label の場合に期待通りの検証結果を返すこと", ({ template, expected }) => {
    expect(validateChapterTitleTemplate(template)).toBe(expected);
  });
});

describe("EPUB生成リクエストの正規化パーサー (parseEpubRequestPayload)", () => {
  it("有効な最小ペイロードでデフォルトテーマ・並び順を補完し、配列を重複排除すること", () => {
    const parsed = parseEpubRequestPayload({
      filter: { maxCount: 25, hashtag: "", startDate: "" },
      metadata: {
        title: "  旅行記  ",
      },
      selectedMediaIds: ["1", "1", "2"],
      selectedCarouselChildren: {
        "1": ["c1", "c1", "c2"],
      },
    });

    expect(parsed).toEqual({
      filter: {
        hashtag: undefined,
        startDate: undefined,
        endDate: undefined,
        maxCount: 25,
      },
      metadata: {
        title: "旅行記",
        author: "",
        contact: "",
        instagramUrl: "",
        language: undefined,
        coverTheme: "navy",
      },
      coverTheme: "navy",
      sortOrder: "desc",
      chapterTitleTemplate: "Post {N}: {YYYY/MM/DD}",
      timeZone: "UTC",
      selectedMediaIds: ["1", "2"],
      excludedMediaIds: undefined,
      selectedCarouselChildren: {
        "1": ["c1", "c2"],
      },
    });
  });

  it("metadata.author / contact / instagramUrl に空文字が渡された場合も許容すること", () => {
    const parsed = parseEpubRequestPayload({
      filter: { maxCount: 10 },
      metadata: {
        title: "My Book",
        author: "",
        contact: "",
        instagramUrl: "",
      },
    });

    expect(parsed.metadata).toEqual({
      title: "My Book",
      author: "",
      contact: "",
      instagramUrl: "",
      language: undefined,
      coverTheme: "navy",
    });
  });

  it("トップレベル未指定時は metadata.coverTheme と filter.sortOrder へフォールバックすること", () => {
    const parsed = parseEpubRequestPayload({
      filter: { maxCount: 10, sortOrder: "asc" },
      metadata: {
        ...validMetadata,
        coverTheme: "ivory",
      },
    });

    expect(parsed.coverTheme).toBe("ivory");
    expect(parsed.sortOrder).toBe("asc");
    expect(parsed.metadata.coverTheme).toBe("ivory");
  });

  it.each([
    {
      label: "リクエスト本体が null",
      raw: null,
      expectedMessage: "EPUB生成リクエストの形式が不正です",
    },
    {
      label: "filter.maxCount が 0",
      raw: { filter: { maxCount: 0 }, metadata: validMetadata },
      expectedMessage: "filter.maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "filter.maxCount が小数 (0.5)",
      raw: { filter: { maxCount: 0.5 }, metadata: validMetadata },
      expectedMessage: "filter.maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "filter.maxCount が小数 (10.5)",
      raw: { filter: { maxCount: 10.5 }, metadata: validMetadata },
      expectedMessage: "filter.maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "filter.maxCount が上限超過 (501)",
      raw: { filter: { maxCount: 501 }, metadata: validMetadata },
      expectedMessage: "filter.maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "filter.maxCount が文字列",
      raw: { filter: { maxCount: "10" }, metadata: validMetadata },
      expectedMessage: "filter.maxCount は 1 以上 500 以下の整数で指定してください",
    },
    {
      label: "filter.startDate が不正形式",
      raw: { filter: { maxCount: 10, startDate: "2026/09/01" }, metadata: validMetadata },
      expectedMessage: "日付は YYYY-MM-DD 形式の有効な日付で指定してください",
    },
    {
      label: "filter.endDate が存在しない暦日 (2026-02-30)",
      raw: { filter: { maxCount: 10, endDate: "2026-02-30" }, metadata: validMetadata },
      expectedMessage: "日付は YYYY-MM-DD 形式の有効な日付で指定してください",
    },
    {
      label: "filter.startDate > filter.endDate の逆転期間",
      raw: {
        filter: { maxCount: 10, startDate: "2026-10-21", endDate: "2026-10-20" },
        metadata: validMetadata,
      },
      expectedMessage: "開始日は終了日以前の日付を指定してください",
    },
    {
      label: "selectedMediaIds の要素に非文字列が混入",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        selectedMediaIds: [123],
      },
      expectedMessage: "selectedMediaIds は文字列配列で指定してください",
    },
    {
      label: "excludedMediaIds の要素に非文字列が混入",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        excludedMediaIds: [null],
      },
      expectedMessage: "excludedMediaIds は文字列配列で指定してください",
    },
    {
      label: "metadata.title が空文字",
      raw: { filter: { maxCount: 10 }, metadata: { ...validMetadata, title: "" } },
      expectedMessage: "書籍タイトルを入力してください",
    },
    {
      label: "metadata.title が空白のみ",
      raw: { filter: { maxCount: 10 }, metadata: { ...validMetadata, title: "   " } },
      expectedMessage: "書籍タイトルを入力してください",
    },
    {
      label: "不正な coverTheme",
      raw: { filter: { maxCount: 10 }, metadata: validMetadata, coverTheme: "orange" },
      expectedMessage: "coverTheme の値が不正です",
    },
    {
      label: "不正な sortOrder",
      raw: { filter: { maxCount: 10 }, metadata: validMetadata, sortOrder: "random" },
      expectedMessage: "sortOrder の値が不正です",
    },
    {
      label: "selectedMediaIds と excludedMediaIds の同時指定",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        selectedMediaIds: ["1"],
        excludedMediaIds: ["2"],
      },
      expectedMessage: "selectedMediaIds と excludedMediaIds を同時に指定することはできません",
    },
    {
      label: "chapterTitleTemplate が空文字",
      raw: { filter: { maxCount: 10 }, metadata: validMetadata, chapterTitleTemplate: "" },
      expectedMessage: "ページタイトルを入力してください",
    },
    {
      label: "chapterTitleTemplate が51文字超過",
      raw: {
        filter: { maxCount: 10 },
        metadata: validMetadata,
        chapterTitleTemplate: "a".repeat(51),
      },
      expectedMessage: "ページタイトルは50文字以内で入力してください",
    },
    {
      label: "不正な timeZone",
      raw: { filter: { maxCount: 10 }, metadata: validMetadata, timeZone: "Invalid/Zone" },
      expectedMessage: "timeZone の値が不正です",
    },
  ])(
    "不正入力 ($label) で EpubRequestValidationError を送出すること",
    ({ raw, expectedMessage }) => {
      expect(() => parseEpubRequestPayload(raw)).toThrow(EpubRequestValidationError);
      expect(() => parseEpubRequestPayload(raw)).toThrow(expectedMessage);
    },
  );
});

describe("デモ用EPUB生成リクエストの正規化パーサー (parseEpubDemoRequestPayload)", () => {
  it("デモ投稿配列とオプション指定を正しく正規化すること", () => {
    const parsed = parseEpubDemoRequestPayload({
      filter: { maxCount: 5, sortOrder: "asc" },
      metadata: { title: "Demo Book", coverTheme: "purple" },
      items: [
        {
          id: "demo-1",
          permalink: "https://instagram.com/p/demo-1",
          timestamp: "2026-10-01T00:00:00Z",
          media_type: "IMAGE",
          media_url: "https://example.com/demo-1.jpg",
        },
      ],
    });

    expect(parsed.coverTheme).toBe("purple");
    expect(parsed.sortOrder).toBe("asc");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.metadata.contact).toBe("");
  });
});
