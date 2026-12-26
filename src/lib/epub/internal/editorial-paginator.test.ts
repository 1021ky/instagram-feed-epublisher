/**
 * @file まえがき・あとがき・著者紹介テキスト自動ページ分割の単体テスト。
 */
import { describe, expect, it } from "vitest";
import { estimateAuthorHeaderHeightPx, paginateEditorialText } from "./editorial-paginator";

describe("まえがき・あとがき・著者紹介ページの自動分割 (paginateEditorialText)", () => {
  it("空文字または空白のみの場合はページ配列を空で返すこと", () => {
    expect(paginateEditorialText({ title: "まえがき", text: "" })).toEqual([]);
    expect(paginateEditorialText({ title: "あとがき", text: "   \n\t　" })).toEqual([]);
  });

  it("50 改行（400 文字以内）の本文を文字欠損なく複数ページへ自動分割すること", () => {
    const text = Array.from({ length: 50 }, (_, index) => `${index + 1}行目`).join("\n");
    const slices = paginateEditorialText({ title: "まえがき", text });

    expect(slices.length).toBeGreaterThanOrEqual(3);
    expect(slices[0]?.showTitle).toBe(true);
    expect(slices[0]?.showAuthorHeader).toBe(true);
    for (const slice of slices.slice(1)) {
      expect(slice.showTitle).toBe(false);
      expect(slice.showAuthorHeader).toBe(false);
    }
    expect(slices.map((slice) => slice.text).join("\n")).toBe(text);
  });

  it("著者ヘッダー領域の高さ予約がある場合は 1 ページ目の収容行数が適切に抑えられること", () => {
    const text = Array.from({ length: 22 }, (_, index) => `紹介${index + 1}`).join("\n");
    const withoutHeader = paginateEditorialText({ title: "著者紹介", text });
    const headerHeight = estimateAuthorHeaderHeightPx({
      hasAvatar: true,
      author: "@creator",
      instagramUrl: "https://instagram.com/creator",
      contact: "creator@example.com",
    });
    const withHeader = paginateEditorialText({
      title: "著者紹介",
      text,
      extraFirstPageHeaderHeightPx: headerHeight,
    });

    expect(headerHeight).toBeGreaterThan(140);
    expect(withHeader[0]?.text.split("\n").length ?? 0).toBeLessThan(
      withoutHeader[0]?.text.split("\n").length ?? 0,
    );
  });
});
