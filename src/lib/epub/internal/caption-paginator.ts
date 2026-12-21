/**
 * @file 固定レイアウト（1200x1920）で長文キャプションが溢れないよう、fontkit の実フォントメトリクスと linebreak（Unicode UAX #14）で行折り返し・自動ページ分割するモジュール。
 */
import { readFileSync } from "node:fs";
import { create as createFontkitFont } from "fontkit";
import type { FontkitFont, FontkitFontCollection } from "fontkit";
import { LineBreaker } from "linebreak";
import { resolveFontPath } from "./cover-renderer";
import { PAGE_VIEWPORT } from "./page-layout";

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

/**
 * 幅計測に用いるフォントスタイル種別。
 */
export type CaptionFontRole = "body" | "title";

/**
 * 幅計測に利用する読み込み済みフォント対（本文用・見出し用）。
 */
export interface CaptionMeasurementFonts {
  /** 本文（p.caption）用のフォント */
  body: FontkitFont;
  /** 見出し（h1.caption-title）用のフォント */
  title: FontkitFont;
}

/** キャプションページの左右パディング（px・book_layout/layout.css の `.caption-page` と一致） */
const CAPTION_PAGE_PADDING_X_PX = 96;

/** キャプションページの上下パディング（px・book_layout/layout.css の `.caption-page` と一致） */
const CAPTION_PAGE_PADDING_Y_PX = 112;

/** キャプションページの内側コンテンツ領域幅（px: 1200 - 96 * 2 = 1008） */
export const CAPTION_CONTENT_WIDTH_PX = PAGE_VIEWPORT.width - CAPTION_PAGE_PADDING_X_PX * 2;

/** キャプションページの内側コンテンツ領域高さ（px: 1920 - 112 * 2 = 1696） */
export const CAPTION_CONTENT_HEIGHT_PX = PAGE_VIEWPORT.height - CAPTION_PAGE_PADDING_Y_PX * 2;

/** リーダー間のサブピクセル丸め・カーニング差を吸収するための横幅安全係数 */
const LINE_WIDTH_SAFETY_RATIO = 0.92;

/** リーダー間の行高丸め差を吸収し下部見切れを防ぐための縦幅安全係数 */
const PAGE_HEIGHT_SAFETY_RATIO = 0.85;

/** 1 行あたりの安全許容幅（px: 1008 * 0.92 = 927） */
export const CAPTION_MAX_LINE_WIDTH_PX = Math.floor(
  CAPTION_CONTENT_WIDTH_PX * LINE_WIDTH_SAFETY_RATIO,
);

/** 1 ページあたりの安全許容高さ（px: 1696 * 0.85 = 1441） */
export const CAPTION_SAFE_CONTENT_HEIGHT_PX = Math.floor(
  CAPTION_CONTENT_HEIGHT_PX * PAGE_HEIGHT_SAFETY_RATIO,
);

/** 本文フォントサイズ（px・book_layout/layout.css の `p.caption` と一致） */
export const CAPTION_BODY_FONT_SIZE_PX = 38;

/** 本文 1 行あたりの高さ（px: 38 * 1.65 = 62.7） */
export const CAPTION_BODY_LINE_HEIGHT_PX = CAPTION_BODY_FONT_SIZE_PX * 1.65;

/** 見出しフォントサイズ（px・book_layout/layout.css の `.caption-title` と一致） */
export const CAPTION_TITLE_FONT_SIZE_PX = 48;

/** 見出し 1 行あたりの高さ（px: 48 * 1.35 = 64.8） */
export const CAPTION_TITLE_LINE_HEIGHT_PX = CAPTION_TITLE_FONT_SIZE_PX * 1.35;

/** 見出しの下部パディング・下マージン・枠線分の固定高さ（px: 24 + 40 + 2 = 66） */
export const CAPTION_TITLE_CHROME_HEIGHT_PX = 24 + 40 + 2;

/** 最終ページの元投稿リンク領域高さ（px: margin-top 40 + padding-top 24 + border 1 + 30 * 1.5 = 110） */
const CAPTION_POST_LINK_HEIGHT_PX = 40 + 24 + 1 + 30 * 1.5;

/** タイトル・リンクを除いた継続ページ 1 ページあたりの最大本文行数 */
export const CAPTION_BASE_LINES_PER_PAGE = Math.floor(
  CAPTION_SAFE_CONTENT_HEIGHT_PX / CAPTION_BODY_LINE_HEIGHT_PX,
);

/** 絵文字（フォント未収録で端末カラー絵文字へフォールバックされる文字）の安全側幅係数（em） */
const EMOJI_FALLBACK_WIDTH_EM = 1.3;

/** フォント未収録グリフ（`.notdef`）に対する安全側幅係数（em） */
const MISSING_GLYPH_FALLBACK_WIDTH_EM = 1.1;

/** 結合絵文字や長大トークンの安全分割に用いる書記素クラスタセグメンタ */
const graphemeSegmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });

/** カラー絵文字・国旗（地域指標記号）の判定パターン */
const EMOJI_OR_FLAG_PATTERN = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

/** 計測用フォントのモジュールスコープキャッシュ（初回 1 回のみパース） */
let cachedMeasurementFonts: CaptionMeasurementFonts | null = null;

/** フォントごとの書記素クラスタ幅（フォント単位）キャッシュ */
const graphemeAdvanceCache = new WeakMap<FontkitFont, Map<string, number>>();

/**
 * `fontkit` がコレクションを返した場合に先頭フォントを取り出します。
 */
function unwrapFont(fontOrCollection: FontkitFont | FontkitFontCollection): FontkitFont {
  if ("fonts" in fontOrCollection) {
    const first = fontOrCollection.fonts[0];
    if (!first) {
      throw new Error("フォントコレクションに利用可能なフォントが含まれていません");
    }
    return first;
  }
  return fontOrCollection;
}

/**
 * バイナリバッファ（TTF / OTF / WOFF / WOFF2）から計測用フォントを生成します。
 */
export function createMeasurementFontFromBuffer(buffer: Uint8Array): FontkitFont {
  return unwrapFont(createFontkitFont(buffer));
}

/**
 * 幅計測に用いる本文・見出しフォントを遅延ロードしてキャッシュします。
 */
export function getMeasurementFonts(): CaptionMeasurementFonts {
  if (cachedMeasurementFonts) {
    return cachedMeasurementFonts;
  }

  const bodyPath = resolveFontPath("NotoSansJP-Regular.woff2");
  const titlePath = resolveFontPath("NotoSansJP-Bold.woff2");

  cachedMeasurementFonts = {
    body: createMeasurementFontFromBuffer(readFileSync(/*turbopackIgnore: true*/ bodyPath)),
    title: createMeasurementFontFromBuffer(readFileSync(/*turbopackIgnore: true*/ titlePath)),
  };
  return cachedMeasurementFonts;
}

/**
 * テスト用: 計測用フォントのインメモリキャッシュを差し替えまたはリセットします。
 */
export function setMeasurementFontsCache(fonts: CaptionMeasurementFonts | null): void {
  cachedMeasurementFonts = fonts;
}

/**
 * 1 書記素クラスタのフォント単位幅（`unitsPerEm` 基準）をキャッシュ付きで計測します。
 *
 * Why:
 * - カラー絵文字・国旗は Noto Sans JP にグリフが無く端末フォントへフォールバックされるため、
 *   `.notdef` 幅をそのまま使わず安全側の係数へフォールバックする。
 */
function measureGraphemeUnits(grapheme: string, font: FontkitFont): number {
  let fontCache = graphemeAdvanceCache.get(font);
  if (!fontCache) {
    fontCache = new Map<string, number>();
    graphemeAdvanceCache.set(font, fontCache);
  }

  const cached = fontCache.get(grapheme);
  if (cached !== undefined) {
    return cached;
  }

  let advanceUnits: number;
  if (EMOJI_OR_FLAG_PATTERN.test(grapheme)) {
    advanceUnits = font.unitsPerEm * EMOJI_FALLBACK_WIDTH_EM;
  } else {
    const codePoints = Array.from(grapheme, (char) => char.codePointAt(0) ?? 0);
    if (codePoints.length === 1) {
      const codePoint = codePoints[0] ?? 0;
      advanceUnits = font.hasGlyphForCodePoint(codePoint)
        ? font.glyphForCodePoint(codePoint).advanceWidth
        : font.unitsPerEm * MISSING_GLYPH_FALLBACK_WIDTH_EM;
    } else if (codePoints.every((cp) => font.hasGlyphForCodePoint(cp))) {
      advanceUnits = font.layout(grapheme).advanceWidth;
    } else {
      advanceUnits = font.unitsPerEm * MISSING_GLYPH_FALLBACK_WIDTH_EM;
    }
  }

  fontCache.set(grapheme, advanceUnits);
  return advanceUnits;
}

/**
 * 指定フォント・サイズで文字列を描画した際の視覚幅（px）を実フォントメトリクスから算出します。
 *
 * @param text - 計測対象文字列
 * @param role - 計測対象スタイル（既定: `"body"`）
 * @param customFont - テスト・差し替え用フォント（省略時は既定のキャッシュフォント）
 * @returns 算出された視覚幅（px）
 */
export function measureTextWidthPx(
  text: string,
  role: CaptionFontRole = "body",
  customFont?: FontkitFont,
): number {
  if (text.length === 0) {
    return 0;
  }

  const font = customFont ?? getMeasurementFonts()[role];
  const fontSizePx = role === "title" ? CAPTION_TITLE_FONT_SIZE_PX : CAPTION_BODY_FONT_SIZE_PX;
  const scale = fontSizePx / font.unitsPerEm;

  let totalUnits = 0;
  for (const { segment } of graphemeSegmenter.segment(text)) {
    totalUnits += measureGraphemeUnits(segment, font);
  }
  return totalUnits * scale;
}

/**
 * 1 行幅に収まらない単一の長いトークン（長大 URL や連続ハッシュタグ等）を書記素クラスタ単位で分割します。
 */
function splitOversizedToken(
  token: string,
  maxWidthPx: number,
  role: CaptionFontRole,
  font: FontkitFont,
): { completedLines: string[]; remainder: string; remainderWidth: number } {
  const completedLines: string[] = [];
  let current = "";
  let currentWidth = 0;

  for (const { segment } of graphemeSegmenter.segment(token)) {
    const segWidth = measureTextWidthPx(segment, role, font);
    if (current.length > 0 && currentWidth + segWidth > maxWidthPx) {
      completedLines.push(current);
      current = segment;
      currentWidth = segWidth;
    } else {
      current += segment;
      currentWidth += segWidth;
    }
  }

  return {
    completedLines,
    remainder: current,
    remainderWidth: currentWidth,
  };
}

/**
 * 1 論理行を Unicode UAX #14（`linebreak`）と実フォント幅（`fontkit`）で安全幅以内の視覚行配列へ折り返します。
 */
export function wrapLogicalLine(
  logicalLine: string,
  maxWidthPx: number,
  role: CaptionFontRole,
  font: FontkitFont,
): string[] {
  if (logicalLine.length === 0) {
    return [""];
  }

  const breaker = new LineBreaker(logicalLine);
  const wrapped: string[] = [];
  let currentLine = "";
  let currentWidth = 0;
  let lastPosition = 0;

  for (let brk = breaker.nextBreak(); brk !== null; brk = breaker.nextBreak()) {
    const token = logicalLine.slice(lastPosition, brk.position);
    lastPosition = brk.position;
    if (token.length === 0) {
      continue;
    }

    const tokenWidth = measureTextWidthPx(token, role, font);

    if (currentLine.length > 0 && currentWidth + tokenWidth > maxWidthPx) {
      wrapped.push(currentLine);
      currentLine = "";
      currentWidth = 0;
    }

    if (tokenWidth > maxWidthPx) {
      const split = splitOversizedToken(token, maxWidthPx, role, font);
      wrapped.push(...split.completedLines);
      currentLine = split.remainder;
      currentWidth = split.remainderWidth;
    } else {
      currentLine += token;
      currentWidth += tokenWidth;
    }
  }

  if (currentLine.length > 0) {
    wrapped.push(currentLine);
  }
  return wrapped;
}

/**
 * タイトルの表示行数に応じた 1 ページ目の本文許容行数（元投稿リンク差し引き前・差し引き後）を算出します。
 */
function resolveFirstPageBodyCapacities(
  title: string,
  titleFont: FontkitFont,
): { withoutLink: number; withLink: number } {
  const normalizedTitle = title.replace(/\r\n?/g, "\n").trim();
  const titleLines = normalizedTitle
    ? normalizedTitle
        .split("\n")
        .flatMap((line) => wrapLogicalLine(line, CAPTION_MAX_LINE_WIDTH_PX, "title", titleFont))
        .length
    : 1;

  const titleHeightPx = titleLines * CAPTION_TITLE_LINE_HEIGHT_PX + CAPTION_TITLE_CHROME_HEIGHT_PX;
  const availableWithoutLink = CAPTION_SAFE_CONTENT_HEIGHT_PX - titleHeightPx;
  const availableWithLink = availableWithoutLink - CAPTION_POST_LINK_HEIGHT_PX;

  return {
    withoutLink: Math.max(4, Math.floor(availableWithoutLink / CAPTION_BODY_LINE_HEIGHT_PX)),
    withLink: Math.max(2, Math.floor(availableWithLink / CAPTION_BODY_LINE_HEIGHT_PX)),
  };
}

/**
 * 継続ページの最終ページ（元投稿リンクあり）に収められる本文最大行数を算出します。
 */
function resolveContinuationLastPageCapacity(): number {
  const availableWithLink = CAPTION_SAFE_CONTENT_HEIGHT_PX - CAPTION_POST_LINK_HEIGHT_PX;
  return Math.max(2, Math.floor(availableWithLink / CAPTION_BODY_LINE_HEIGHT_PX));
}

/**
 * 視覚行配列を各ページ容量および最終ページのリンク領域に従ってページ単位へ分割します。
 */
function packVisualLinesIntoPages(
  visualLines: string[],
  firstPageCapacities: { withoutLink: number; withLink: number },
): string[][] {
  const pages: string[][] = [];
  let cursor = 0;

  while (cursor < visualLines.length) {
    const capacity =
      pages.length === 0 ? firstPageCapacities.withoutLink : CAPTION_BASE_LINES_PER_PAGE;
    pages.push(visualLines.slice(cursor, cursor + capacity));
    cursor += capacity;
  }

  const lastIndex = pages.length - 1;
  const lastMaxWithLink =
    lastIndex === 0 ? firstPageCapacities.withLink : resolveContinuationLastPageCapacity();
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
 * @param input - 章タイトルとキャプション本文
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

  const fonts = getMeasurementFonts();
  const visualLines = normalizedCaption
    .split("\n")
    .flatMap((line) => wrapLogicalLine(line, CAPTION_MAX_LINE_WIDTH_PX, "body", fonts.body));
  const firstPageCapacities = resolveFirstPageBodyCapacities(input.title, fonts.title);
  const packedPages = packVisualLinesIntoPages(visualLines, firstPageCapacities);

  return packedPages.map((lines, pageIndex) => ({
    pageIndex,
    totalPages: packedPages.length,
    showTitle: pageIndex === 0,
    showPostLink: pageIndex === packedPages.length - 1,
    text: lines.join("\n"),
  }));
}
