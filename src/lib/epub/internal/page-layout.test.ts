/**
 * @file 固定レイアウト EPUB 3 の基準寸法・見開き属性解決ロジックの単体テスト。
 */
import { describe, expect, it } from "vitest";
import {
  COVER_DIMENSIONS,
  FIXED_LAYOUT_PAGE_PROGRESSION_DIRECTION,
  FIXED_LAYOUT_RENDITION,
  PAGE_VIEWPORT,
  resolvePostSpreadProperties,
} from "./page-layout";

describe("固定レイアウト基準定数 (page-layout)", () => {
  it("表紙と本文のキャンバス比率が 1.6:1 で一致し固定レイアウト既定値が正しいこと", () => {
    expect(COVER_DIMENSIONS).toEqual({ width: 1600, height: 2560 });
    expect(PAGE_VIEWPORT).toEqual({ width: 1200, height: 1920 });
    expect(COVER_DIMENSIONS.height / COVER_DIMENSIONS.width).toBeCloseTo(1.6, 5);
    expect(PAGE_VIEWPORT.height / PAGE_VIEWPORT.width).toBeCloseTo(1.6, 5);
    expect(FIXED_LAYOUT_RENDITION).toEqual({
      layout: "pre-paginated",
      orientation: "auto",
      spread: "landscape",
    });
    expect(FIXED_LAYOUT_PAGE_PROGRESSION_DIRECTION).toBe("ltr");
  });
});

describe("投稿内ページの見開き属性割り当て (resolvePostSpreadProperties)", () => {
  it.each([
    {
      label: "ページ数 0 件",
      pageCount: 0,
      expected: [],
    },
    {
      label: "1 ページのみの投稿",
      pageCount: 1,
      expected: ["page-spread-left"],
    },
    {
      label: "単一写真 + 1 ページキャプション（2 ページ見開き）",
      pageCount: 2,
      expected: ["page-spread-left", "page-spread-right"],
    },
    {
      label: "2 枚カルーセル + 1 ページキャプション（3 ページ）",
      pageCount: 3,
      expected: ["page-spread-left", "page-spread-right", "page-spread-left"],
    },
    {
      label: "3 枚カルーセル + 1 ページキャプション（4 ページ・2 見開き）",
      pageCount: 4,
      expected: ["page-spread-left", "page-spread-right", "page-spread-left", "page-spread-right"],
    },
  ])("$label に対して先頭左ページ基準で交互に見開き属性を返すこと", ({ pageCount, expected }) => {
    expect(resolvePostSpreadProperties(pageCount)).toEqual(expected);
  });
});
