/**
 * @file まえがき・あとがき・著者紹介ページを固定レイアウト（1200×1920）へ安全に自動ページ分割するモジュール。
 *
 * `caption-paginator.ts` の `fontkit` + `linebreak` 行折り返し基盤と安全マージン定数を再利用し、
 * 1 ページ目の見出しおよび著者プロフィールヘッダー領域の高さを差し引いた上でページ分割する。
 */
import {
  CAPTION_BASE_LINES_PER_PAGE,
  CAPTION_BODY_LINE_HEIGHT_PX,
  CAPTION_MAX_LINE_WIDTH_PX,
  CAPTION_SAFE_CONTENT_HEIGHT_PX,
  CAPTION_TITLE_CHROME_HEIGHT_PX,
  CAPTION_TITLE_LINE_HEIGHT_PX,
  getMeasurementFonts,
  wrapLogicalLine,
} from "./caption-paginator";

/**
 * まえがき・あとがき・著者紹介ページの分割入力パラメータ。
 */
export interface PaginateEditorialTextInput {
  /** 1 ページ目の見出しタイトル（例: `"まえがき"` / `"あとがき"` / `"著者紹介"`） */
  title: string;
  /** 本文テキスト（改行 `\n` 保持） */
  text: string;
  /** 1 ページ目で著者プロフィール領域等として追加予約する高さ（px、既定: `0`） */
  extraFirstPageHeaderHeightPx?: number;
}

/**
 * 固定レイアウト 1 ページ分に収まる前付け・後付けページ分割結果。
 */
export interface EditorialPageSlice {
  /** ページ連番（0 始まり） */
  pageIndex: number;
  /** 総ページ数 */
  totalPages: number;
  /** 見出し `<h1>` を表示するか（1 ページ目のみ `true`） */
  showTitle: boolean;
  /** 著者ヘッダー領域を表示するか（1 ページ目のみ `true`） */
  showAuthorHeader: boolean;
  /** 当該ページへ出力する本文テキスト */
  text: string;
}

/**
 * 著者紹介ページ 1 ページ目でヘッダー（アイコン・著者名・URL・連絡先）に予約する概算高さを算出する。
 */
export function estimateAuthorHeaderHeightPx(params: {
  hasAvatar: boolean;
  author?: string;
  instagramUrl?: string;
  contact?: string;
}): number {
  const detailLines =
    (params.author?.trim() ? 1 : 0) +
    (params.instagramUrl?.trim() ? 2 : 0) +
    (params.contact?.trim() ? 2 : 0);

  if (!params.hasAvatar && detailLines === 0) {
    return 0;
  }

  const metaHeightPx = Math.max(detailLines * 48, 0);
  const blockHeightPx = params.hasAvatar ? Math.max(140, metaHeightPx) : metaHeightPx;
  // 余白（下パディング・下マージン・区切り線）を含めて安全側に見積もる
  return blockHeightPx + 76;
}

/**
 * まえがき・あとがき・著者紹介テキストを固定レイアウト 1200×1920 の安全領域へ自動分割します。
 *
 * @param input - 見出し・本文・1 ページ目追加ヘッダー予約高さ
 * @returns 1 ページ以上の分割結果配列
 */
export function paginateEditorialText(input: PaginateEditorialTextInput): EditorialPageSlice[] {
  const normalizedText = input.text.replace(/\r\n?/g, "\n");
  if (normalizedText.trim().length === 0) {
    return [];
  }

  const fonts = getMeasurementFonts();
  const visualLines = normalizedText
    .split("\n")
    .flatMap((line) => wrapLogicalLine(line, CAPTION_MAX_LINE_WIDTH_PX, "body", fonts.body));

  const titleLines = wrapLogicalLine(
    input.title.trim() || " ",
    CAPTION_MAX_LINE_WIDTH_PX,
    "title",
    fonts.title,
  ).length;
  const titleHeightPx = titleLines * CAPTION_TITLE_LINE_HEIGHT_PX + CAPTION_TITLE_CHROME_HEIGHT_PX;
  const extraHeaderHeightPx = Math.max(0, input.extraFirstPageHeaderHeightPx ?? 0);
  const firstPageAvailablePx = CAPTION_SAFE_CONTENT_HEIGHT_PX - titleHeightPx - extraHeaderHeightPx;
  const firstPageCapacity = Math.max(
    4,
    Math.floor(firstPageAvailablePx / CAPTION_BODY_LINE_HEIGHT_PX),
  );

  const pages: string[][] = [];
  let cursor = 0;
  while (cursor < visualLines.length) {
    const capacity = pages.length === 0 ? firstPageCapacity : CAPTION_BASE_LINES_PER_PAGE;
    pages.push(visualLines.slice(cursor, cursor + capacity));
    cursor += capacity;
  }

  return pages.map((lines, pageIndex) => ({
    pageIndex,
    totalPages: pages.length,
    showTitle: pageIndex === 0,
    showAuthorHeader: pageIndex === 0,
    text: lines.join("\n"),
  }));
}
