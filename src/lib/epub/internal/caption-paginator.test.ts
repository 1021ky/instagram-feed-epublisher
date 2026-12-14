/**
 * @file 固定レイアウト向けキャプション自動ページ分割ロジック（fontkit 実フォント計測・linebreak UAX #14）の単体テスト。
 */
import { readFile } from "node:fs/promises";
import subsetFont from "subset-font";
import { afterEach, describe, expect, it } from "vitest";
import {
  CAPTION_BASE_LINES_PER_PAGE,
  CAPTION_BODY_FONT_SIZE_PX,
  CAPTION_MAX_LINE_WIDTH_PX,
  createMeasurementFontFromBuffer,
  measureTextWidthPx,
  paginateCaption,
  setMeasurementFontsCache,
} from "./caption-paginator";
import { resolveFontPath } from "./cover-renderer";

/** 2,200 文字（Instagram キャプション上限相当）の日本語テスト本文 */
const maxLengthJapaneseCaption = "あいうえおかきくけこ写真集の記録を残すテスト文章です。".repeat(
  88,
);

/** 結合絵文字・国旗・家族絵文字を含むテスト本文 */
const complexEmojiCaption = "家族旅行の思い出👨‍👩‍👧‍👦🇯🇵✨\n".repeat(45);

afterEach(() => {
  setMeasurementFontsCache(null);
});

describe("実フォント視覚幅計測 (measureTextWidthPx)", () => {
  it("空文字は 0px を返し、全角日本語はフォントサイズ×文字数の実幅を返すこと", () => {
    expect(measureTextWidthPx("")).toBe(0);
    expect(measureTextWidthPx("あいうえおかきくけこ")).toBeCloseTo(
      CAPTION_BODY_FONT_SIZE_PX * 10,
      1,
    );
  });

  it("プロポーショナル英字のグリフ幅差（i と W）およびタイトルと本文のサイズ差を実フォントで計測できること", () => {
    const narrowWidth = measureTextWidthPx("iiiiiiiiii");
    const wideWidth = measureTextWidthPx("WWWWWWWWWW");
    expect(narrowWidth).toBeGreaterThan(0);
    expect(wideWidth).toBeGreaterThan(narrowWidth * 2.5);

    const bodyWidth = measureTextWidthPx("写真集タイトル", "body");
    const titleWidth = measureTextWidthPx("写真集タイトル", "title");
    expect(titleWidth).toBeGreaterThan(bodyWidth);
  });

  it("結合絵文字（ZWJ 家族絵文字 1 書記素）は安全なフォールバック幅を返すこと", () => {
    const emojiWidth = measureTextWidthPx("👨‍👩‍👧‍👦");
    expect(emojiWidth).toBeGreaterThanOrEqual(CAPTION_BODY_FONT_SIZE_PX);
    expect(emojiWidth).toBeLessThanOrEqual(CAPTION_BODY_FONT_SIZE_PX * 1.6);
  });

  it("WOFF2 形式のフォントバッファからも TTF と同じ視覚幅を計測できること", async () => {
    const ttfBuffer = await readFile(resolveFontPath("NotoSansJP-Regular.ttf"));
    const sample = "京都の街並み Hello World 2026";
    const woff2Buffer = await subsetFont(ttfBuffer, sample, { targetFormat: "woff2" });
    const woff2Font = createMeasurementFontFromBuffer(woff2Buffer);

    expect(measureTextWidthPx(sample, "body", woff2Font)).toBeCloseTo(
      measureTextWidthPx(sample, "body"),
      2,
    );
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

  it("2,200 文字の日本語長文キャプションを文字欠損なく複数ページへ分割し全行が安全幅以内に収まること", () => {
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
      const lines = page.text.split("\n");
      expect(lines.length).toBeLessThanOrEqual(CAPTION_BASE_LINES_PER_PAGE);
      for (const line of lines) {
        expect(measureTextWidthPx(line)).toBeLessThanOrEqual(CAPTION_MAX_LINE_WIDTH_PX);
      }
    }
  });

  it("Unicode UAX #14 に従い日本語の句点行頭禁則および英語単語境界で折り返すこと", () => {
    const japaneseWithPeriod = "あ".repeat(24) + "。続きの文章です。";
    const jaPages = paginateCaption({
      title: "Post 1",
      caption: japaneseWithPeriod,
    });
    const jaLines = jaPages.flatMap((page) => page.text.split("\n"));
    expect(jaLines.length).toBeGreaterThan(1);
    for (const line of jaLines.slice(1)) {
      expect(line.startsWith("。")).toBe(false);
    }

    const englishSentence =
      "Photography captures quiet morning moments across Kyoto streets every autumn season.";
    const enPages = paginateCaption({
      title: "Post 1",
      caption: englishSentence,
    });
    const enLines = enPages.flatMap((page) => page.text.split("\n"));
    expect(enLines.length).toBeGreaterThan(1);
    // 単語の途中で分断されていないこと（各行末尾が空白で終わるか最終行であること）
    for (const line of enLines.slice(0, -1)) {
      expect(line.endsWith(" ")).toBe(true);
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
        expect(measureTextWidthPx(line)).toBeLessThanOrEqual(CAPTION_MAX_LINE_WIDTH_PX);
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
    const caption19Lines = "行\n".repeat(19).trimEnd();
    const shortTitlePages = paginateCaption({
      title: "Post 1",
      caption: caption19Lines,
    });
    const longTitlePages = paginateCaption({
      title:
        "とても長い書籍チャプタータイトルが複数行に折り返されるケースのテスト見出し2026年秋京都写真集",
      caption: caption19Lines,
    });

    expect(shortTitlePages).toHaveLength(1);
    expect(longTitlePages.length).toBeGreaterThan(1);
  });
});
