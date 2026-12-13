/**
 * @file 固定レイアウト EPUB 3（写真集）の基準寸法・レンディション設定・見開き属性解決を提供するモジュール。
 */

/** EPUB 3 固定レイアウトのビューポート寸法（px）。 */
export interface PageViewport {
  width: number;
  height: number;
}

/** EPUB 3 固定レイアウトの OPF レンディション設定。 */
export interface FixedLayoutRendition {
  layout: "pre-paginated";
  orientation: "auto" | "portrait" | "landscape";
  spread: "auto" | "none" | "landscape" | "both";
}

/** スパイン項目へ付与する EPUB 3 見開きページ配置プロパティ。 */
export type PageSpreadProperty = "page-spread-left" | "page-spread-right";

/**
 * 表紙画像の出力寸法（px）。
 * KDP 推奨値（1600x2560 / 縦横比 1.6:1）、Apple Books 短辺最小要件（1400px 以上）、
 * Google Play Books 要件（640px〜7200px）の 3 ストアすべてを 1 ファイルで満たす。
 */
export const COVER_DIMENSIONS: Readonly<PageViewport> = {
  width: 1600,
  height: 2560,
};

/**
 * 固定レイアウト本文ページの基準ビューポート寸法（px）。
 * 表紙と同一の縦横比 1.6:1 に統一することで、KDP ガイドラインのアスペクト比一貫性ルールに準拠する。
 */
export const PAGE_VIEWPORT: Readonly<PageViewport> = {
  width: 1200,
  height: 1920,
};

/**
 * 固定レイアウト EPUB 3 の OPF レンディション設定。
 * PC・タブレット横向き時に見開き表示（左: 写真 / 右: キャプション）とし、スマホ縦向き時は単ページ表示とする。
 */
export const FIXED_LAYOUT_RENDITION: Readonly<FixedLayoutRendition> = {
  layout: "pre-paginated",
  orientation: "auto",
  spread: "landscape",
};

/** EPUB 3 スパインのページ進行方向（横書き左綴じ）。 */
export const FIXED_LAYOUT_PAGE_PROGRESSION_DIRECTION = "ltr" as const;

/**
 * 1 投稿内の連続ページ群に対して、先頭ページを左ページ（`page-spread-left`）基準とした
 * 交互の見開き配置プロパティ配列を生成します。
 *
 * @param pageCount 1 投稿が展開された総ページ数（写真ページ数 + キャプションページ数）
 * @returns 各ページへ付与する `page-spread-left` / `page-spread-right` 配列
 */
export function resolvePostSpreadProperties(pageCount: number): PageSpreadProperty[] {
  if (!Number.isFinite(pageCount) || pageCount <= 0) {
    return [];
  }
  const normalizedCount = Math.floor(pageCount);
  return Array.from({ length: normalizedCount }, (_, index) =>
    index % 2 === 0 ? "page-spread-left" : "page-spread-right",
  );
}
