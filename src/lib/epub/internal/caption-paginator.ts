/**
 * @file 固定レイアウト EPUB 3（1200x1920）で長文キャプションが溢れないよう安全マージン付きで自動ページ分割する純粋モジュール。
 */

/**
 * キャプションページ分割の入力パラメータ。
 */
export interface PaginateCaptionInput {
  /** 1 ページ目の見出しに表示する章タイトル */
  title: string;
  /** 投稿キャプション本文（任意） */
  caption?: string;
}

/**
 * 固定レイアウト 1 ページ分に収まるキャプション分割結果。
 */
export interface CaptionPageSlice {
  /** 投稿内キャプションページ連番（0 始まり） */
  pageIndex: number;
  /** 投稿内キャプション総ページ数 */
  totalPages: number;
  /** 見出し `<h1>` を表示するかどうか（先頭ページのみ true） */
  showTitle: boolean;
  /** 元投稿リンクを表示するかどうか（最終ページのみ true） */
  showPostLink: boolean;
  /** 当該ページへ出力するキャプションテキスト（空キャプション時は空文字） */
  text: string;
}

/** 1 行あたりの保守的な全角換算幅上限（1200px 幅・左右余白 96px・38px 本文の安全見積もり） */
export const CAPTION_MAX_WIDTH_UNITS_PER_LINE = 24;

/** タイトル 1 行あたりの保守的な全角換算幅上限（48px 見出し用） */
export const CAPTION_TITLE_MAX_WIDTH_UNITS_PER_LINE = 18;

/** タイトル・リンクを除いた 1 ページあたり最大行数（下部約 22% の安全マージン込み） */
export const CAPTION_BASE_LINES_PER_PAGE = 20;

/** タイトル周囲の余白・区切り線ぶんの予約行数 */
const CAPTION_TITLE_BASE_RESERVED_LINES = 2;

/** 最終ページの元投稿リンク領域ぶんの予約行数 */
const CAPTION_LINK_RESERVED_LINES = 2;

/** 書記素クラスタ単位で文字列を安全分割するためのセグメンタ */
const graphemeSegmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });

/** 絵文字（カラー絵文字フォールバックにより幅広になりやすい文字）の判定パターン */
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

/** プロポーショナルフォント上で標準英字より幅広な ASCII 文字集合 */
const WIDE_ASCII_CHARS = new Set(["@", "%", "#", "W", "M", "G", "O", "Q"]);

/**
 * 1 書記素クラスタの視覚幅（全角 1 文字 ≈ 1.0 基準・安全側係数込み）を推定します。
 *
 * @param grapheme 判定対象の書記素クラスタ
 * @returns 全角換算の推定幅
 */
function estimateGraphemeWidth(grapheme: string): number {
  if (EMOJI_PATTERN.test(grapheme)) {
    return 1.3;
  }
  const codePoint = grapheme.codePointAt(0) ?? 0;
  if (grapheme.length === 1 && codePoint <= 0x7e) {
    if (WIDE_ASCII_CHARS.has(grapheme)) {
      return 0.85;
    }
    if (codePoint >= 0x30 && codePoint <= 0x5a) {
      return 0.68;
    }
    return 0.58;
  }
  return 1.05;
}

/**
 * 文字列全体の視覚幅（全角換算）を推定します。
 *
 * @param text 計測対象文字列
 * @returns 全角換算の推定幅合計
 */
export function estimateVisualWidth(text: string): number {
  let width = 0;
  for (const { segment } of graphemeSegmenter.segment(text)) {
    width += estimateGraphemeWidth(segment);
  }
  return width;
}

/**
 * 1 論理行を指定幅上限以内の視覚行配列へ書記素単位で折り返します。
 *
 * @param logicalLine 改行を含まない 1 論理行
 * @param maxWidthUnits 1 行あたりの最大視覚幅
 * @returns 折り返し後の視覚行配列
 */
function wrapLogicalLine(logicalLine: string, maxWidthUnits: number): string[] {
  if (logicalLine.length === 0) {
    return [""];
  }

  const wrapped: string[] = [];
  let currentSegments: string[] = [];
  let currentWidth = 0;
  let lastSpaceBreakIndex = -1;
  let widthAtLastSpace = 0;

  for (const { segment } of graphemeSegmenter.segment(logicalLine)) {
    const segWidth = estimateGraphemeWidth(segment);

    if (currentSegments.length > 0 && currentWidth + segWidth > maxWidthUnits) {
      if (lastSpaceBreakIndex > 0 && widthAtLastSpace >= maxWidthUnits * 0.6) {
        wrapped.push(currentSegments.slice(0, lastSpaceBreakIndex).join(""));
        currentSegments = currentSegments.slice(lastSpaceBreakIndex);
        currentWidth = estimateVisualWidth(currentSegments.join(""));
      } else {
        wrapped.push(currentSegments.join(""));
        currentSegments = [];
        currentWidth = 0;
      }
      lastSpaceBreakIndex = -1;
      widthAtLastSpace = 0;
    }

    currentSegments.push(segment);
    currentWidth += segWidth;
    if (segment === " " || segment === "\t") {
      lastSpaceBreakIndex = currentSegments.length;
      widthAtLastSpace = currentWidth;
    }
  }

  if (currentSegments.length > 0) {
    wrapped.push(currentSegments.join(""));
  }
  return wrapped;
}

/**
 * タイトルの表示行数に応じた 1 ページ目の本文許容行数を算出します。
 *
 * @param title 章タイトル文字列
 * @returns 1 ページ目に配置可能な本文行数（リンク領域差し引き前）
 */
function resolveFirstPageMaxLines(title: string): number {
  const normalizedTitle = title.replace(/\r\n?/g, "\n").trim();
  const titleLines = normalizedTitle
    ? normalizedTitle
        .split("\n")
        .flatMap((line) => wrapLogicalLine(line, CAPTION_TITLE_MAX_WIDTH_UNITS_PER_LINE)).length
    : 1;
  const reserved = CAPTION_TITLE_BASE_RESERVED_LINES + titleLines;
  return Math.max(4, CAPTION_BASE_LINES_PER_PAGE - reserved);
}

/**
 * 視覚行配列を各ページ容量および最終ページのリンク予約行数に従ってページ単位へ分割します。
 *
 * @param visualLines 折り返し済みの全視覚行
 * @param firstPageMaxLines 1 ページ目の本文許容行数
 * @returns ページごとの視覚行配列
 */
function packVisualLinesIntoPages(visualLines: string[], firstPageMaxLines: number): string[][] {
  const pages: string[][] = [];
  let cursor = 0;

  while (cursor < visualLines.length) {
    const capacity = pages.length === 0 ? firstPageMaxLines : CAPTION_BASE_LINES_PER_PAGE;
    pages.push(visualLines.slice(cursor, cursor + capacity));
    cursor += capacity;
  }

  const lastIndex = pages.length - 1;
  const lastCapacity = lastIndex === 0 ? firstPageMaxLines : CAPTION_BASE_LINES_PER_PAGE;
  const lastMaxWithLink = Math.max(1, lastCapacity - CAPTION_LINK_RESERVED_LINES);
  const lastPage = pages[lastIndex];

  if (lastPage && lastPage.length > lastMaxWithLink) {
    pages[lastIndex] = lastPage.slice(0, lastMaxWithLink);
    pages.push(lastPage.slice(lastMaxWithLink));
  }

  return pages;
}

/**
 * 投稿タイトルとキャプション本文を、固定レイアウトの各ページに安全に収まる単位へ自動分割します。
 *
 * @param input 章タイトルとキャプション本文
 * @returns 1 ページ以上のキャプションページ分割結果配列
 */
export function paginateCaption(input: PaginateCaptionInput): CaptionPageSlice[] {
  const normalizedCaption = (input.caption ?? "").replace(/\r\n?/g, "\n");
  if (normalizedCaption.trim().length === 0) {
    return [
      {
        pageIndex: 0,
        totalPages: 1,
        showTitle: true,
        showPostLink: true,
        text: "",
      },
    ];
  }

  const visualLines = normalizedCaption
    .split("\n")
    .flatMap((line) => wrapLogicalLine(line, CAPTION_MAX_WIDTH_UNITS_PER_LINE));
  const firstPageMaxLines = resolveFirstPageMaxLines(input.title);
  const packedPages = packVisualLinesIntoPages(visualLines, firstPageMaxLines);

  return packedPages.map((lines, pageIndex) => ({
    pageIndex,
    totalPages: packedPages.length,
    showTitle: pageIndex === 0,
    showPostLink: pageIndex === packedPages.length - 1,
    text: lines.join("\n"),
  }));
}
