/**
 * @file 固定レイアウト向けキャプション自動ページ分割ロジックの単体テスト。
 */
import { describe, expect, it } from "vitest";
import {
  CAPTION_BASE_LINES_PER_PAGE,
  CAPTION_MAX_WIDTH_UNITS_PER_LINE,
  estimateVisualWidth,
  paginateCaption,
} from "./caption-paginator";

/** 2,200 文字（Instagram キャプション上限相当）の日本語テスト本文 */
const maxLengthJapaneseCaption = "あいうえおかきくけこ写真集の記録を残すテスト文章です。".repeat(
  88,
);

/** 結合絵文字・国旗・家族絵文字を含むテスト本文 */
const complexEmojiCaption = "家族旅行の思い出👨‍👩‍👧‍👦🇯🇵✨\n".repeat(45);

describe("テキスト視覚幅見積もり (estimateVisualWidth)", () => {
  it.each([
    { label: "空文字", text: "", min: 0, max: 0 },
    { label: "全角日本語 10 文字", text: "あいうえおかきくけこ", min: 10, max: 11 },
    { label: "半角英小文字 10 文字", text: "abcdefghij", min: 5, max: 7 },
    { label: "複合絵文字（ZWJ 家族絵文字 1 書記素）", text: "👨‍👩‍👧‍👦", min: 1, max: 2 },
  ])("$label の視覚幅が妥当な範囲 ($min..$max) に収まること", ({ text, min, max }) => {
    const width = estimateVisualWidth(text);
    expect(width).toBeGreaterThanOrEqual(min);
    expect(width).toBeLessThanOrEqual(max);
  });
});

describe("キャプション自動ページ分割 (paginateCaption)", () => {
  it.each([
    { label: "undefined キャプション", caption: undefined },
    { label: "空文字キャプション", caption: "" },
    { label: "空白・改行のみのキャプション", caption: "   \n\t\n  " },
  ])("$label は空テキストの単一ページとして返すこと", ({ caption }) => {
    const pages = paginateCaption({
      title: "Post 1: 2026/09/01",
      caption,
    });

    expect(pages).toEqual([
      {
        pageIndex: 0,
        totalPages: 1,
        showTitle: true,
        showPostLink: true,
        text: "",
      },
    ]);
  });

  it("短文キャプションはタイトルと元投稿リンクを含む 1 ページに収まること", () => {
    const pages = paginateCaption({
      title: "Post 1: 2026/09/01",
      caption: "今日のカフェ巡り。\nとても美味しいラテでした。",
    });

    expect(pages).toHaveLength(1);
    expect(pages[0]).toEqual({
      pageIndex: 0,
      totalPages: 1,
      showTitle: true,
      showPostLink: true,
      text: "今日のカフェ巡り。\nとても美味しいラテでした。",
    });
  });

  it("2,200 文字の日本語長文キャプションを文字欠損なく複数ページへ分割すること", () => {
    const pages = paginateCaption({
      title: "Post 1: 2026/09/01",
      caption: maxLengthJapaneseCaption,
    });

    expect(pages.length).toBeGreaterThanOrEqual(4);
    expect(pages[0]?.showTitle).toBe(true);
    expect(pages[0]?.showPostLink).toBe(false);
    expect(pages.at(-1)?.showTitle).toBe(false);
    expect(pages.at(-1)?.showPostLink).toBe(true);

    const reconstructed = pages.map((page) => page.text.replaceAll("\n", "")).join("");
    expect(reconstructed).toBe(maxLengthJapaneseCaption);

    for (const [index, page] of pages.entries()) {
      expect(page.pageIndex).toBe(index);
      expect(page.totalPages).toBe(pages.length);
      expect(page.text.split("\n").length).toBeLessThanOrEqual(CAPTION_BASE_LINES_PER_PAGE);
    }
  });

  it("複合絵文字（ZWJ・国旗）を途中破壊せずに複数ページへ分割すること", () => {
    const pages = paginateCaption({
      title: "Post 2: 2026/09/02",
      caption: complexEmojiCaption,
    });

    expect(pages.length).toBeGreaterThan(1);
    const joined = pages.map((page) => page.text).join("");
    expect(joined).not.toContain("\uFFFD");
    expect(joined.match(/👨‍👩‍👧‍👦/g)).toHaveLength(45);
    expect(joined.match(/🇯🇵/g)).toHaveLength(45);
  });

  it("改行なしの長大 URL やハッシュタグ連続文字列を 1 行幅上限内で安全に折り返し分割すること", () => {
    const longHashtags = "#photography".repeat(120);
    const pages = paginateCaption({
      title: "Post 3: 2026/09/03",
      caption: longHashtags,
    });

    expect(pages.length).toBeGreaterThan(1);
    expect(pages.map((page) => page.text.replaceAll("\n", "")).join("")).toBe(longHashtags);
    for (const page of pages) {
      for (const line of page.text.split("\n")) {
        expect(estimateVisualWidth(line)).toBeLessThanOrEqual(CAPTION_MAX_WIDTH_UNITS_PER_LINE + 2);
      }
    }
  });

  it("CRLF 改行を LF に正規化し連続空行の段落構造を維持して分割すること", () => {
    const captionWithCrlf = "段落1\r\n\r\n段落2\r\n段落3";
    const pages = paginateCaption({
      title: "Post 4: 2026/09/04",
      caption: captionWithCrlf,
    });

    expect(pages).toHaveLength(1);
    expect(pages[0]?.text).toBe("段落1\n\n段落2\n段落3");
  });

  it("長いタイトルが複数行に折り返される場合は 1 ページ目の本文行数を抑えて安全に次ページへ逃がすこと", () => {
    const shortTitlePages = paginateCaption({
      title: "Post 1",
      caption: "行\n".repeat(15).trimEnd(),
    });
    const longTitlePages = paginateCaption({
      title: "とても長い書籍チャプタータイトルが複数行に折り返されるケースのテスト見出し2026",
      caption: "行\n".repeat(15).trimEnd(),
    });

    expect(shortTitlePages).toHaveLength(1);
    expect(longTitlePages.length).toBeGreaterThan(1);
  });
});
