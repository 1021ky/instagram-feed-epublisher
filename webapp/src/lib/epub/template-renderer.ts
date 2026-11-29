/**
 * @file EPUB HTML template renderer aligned with book_layout.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseHTML } from "linkedom";
import { getLogger } from "@/lib/logger";
import type { InstagramMedia } from "@/lib/instagram/types";

const logger = getLogger("epub.template-renderer");

function getLayoutDir(): string {
  const candidates = [
    path.resolve(process.cwd(), "book_layout"),
    path.resolve(process.cwd(), "..", "book_layout"),
  ];
  for (const candidate of candidates) {
    if (existsSync(/*turbopackIgnore: true*/ candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

/**
 * Loads the HTML/CSS template from book_layout.
 */
export async function loadLayoutTemplate() {
  const layoutDir = getLayoutDir();
  const layoutHtmlPath = path.join(layoutDir, "layout.html");
  const layoutCssPath = path.join(layoutDir, "layout.css");
  const [layoutHtml, cssContent] = await Promise.all([
    readFile(layoutHtmlPath, "utf-8"),
    readFile(layoutCssPath, "utf-8"),
  ]);
  return { layoutHtml, cssContent };
}

/**
 * XMLエンティティをエスケープする
 * XHTML/XMLパース時にエラーにならないよう特殊文字を変換
 * @param text - エスケープ対象のテキスト
 * @returns エスケープ後のテキスト
 */
function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * 生成したHTMLがXHTMLとして有効かを検証する
 * @param html - 検証対象のHTML文字列
 * @returns XHTMLとして有効ならtrue、無効ならfalse
 */
function validateXhtml(html: string): boolean {
  try {
    const { document } = parseHTML(html);
    // parsererrorが存在する場合は無効なXML
    const parseErrors = document.querySelectorAll("parsererror");
    if (parseErrors.length > 0) {
      logger.error("生成されたHTMLがXHTMLとして無効です", {
        errorCount: parseErrors.length,
        firstError: parseErrors[0]?.textContent?.slice(0, 200),
      });
      return false;
    }
    return true;
  } catch (error) {
    logger.error("XHTML検証中にエラーが発生しました", {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

export type ChapterRenderOptions = {
  /** カルーセル展開時のページ番号（0始まり） */
  pageIndex?: number;
  /** カルーセル展開時の総ページ数 */
  totalPages?: number;
  /** 出力画像の横幅（px） */
  imageWidth?: number;
  /** 出力画像の高さ（px） */
  imageHeight?: number;
};

/**
 * <img> タグに付与する width / height 属性文字列を生成する。
 * いずれかが未指定または正の有限数でない場合はアスペクト比崩れを防ぐため両方省略する。
 */
function formatImageDimensionsAttr(width?: number, height?: number): string {
  if (
    width === undefined ||
    height === undefined ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  ) {
    return "";
  }
  const roundedWidth = Math.round(width);
  const roundedHeight = Math.round(height);
  if (roundedWidth <= 0 || roundedHeight <= 0) {
    return "";
  }
  return `width="${roundedWidth}" height="${roundedHeight}"`;
}

/**
 * Renders a chapter HTML using the book_layout template.
 */
export function renderChapterHtml(
  template: { layoutHtml: string; cssContent: string },
  item: InstagramMedia,
  imagePath: string,
  options?: ChapterRenderOptions,
): string {
  const totalPages = options?.totalPages ?? 1;
  const pageIndex = options?.pageIndex ?? 0;
  const isSubsequentCarouselPage = totalPages > 1 && pageIndex > 0;

  // 重要: 改行を<br />に変換する前にXMLエスケープを行う
  // これにより<br />タグ自体がエスケープされることを防ぐ
  const rawCaption = isSubsequentCarouselPage ? "" : (item.caption ?? "");
  const escapedCaption = escapeXml(rawCaption);
  const captionHtml = escapedCaption.replace(/\n/g, "<br />");

  // チャプタータイトルもエスケープ（複数枚展開時は連番を付与）
  const baseTitle = item.caption?.slice(0, 32) || "Instagram Post";
  const rawTitle = totalPages > 1 ? `${baseTitle} (${pageIndex + 1}/${totalPages})` : baseTitle;
  const chapterTitle = escapeXml(rawTitle);

  // post_urlもエスケープ（URLのクエリパラメータに&が含まれる場合があるため）
  const postUrl = escapeXml(item.permalink);
  const imageDimensions = formatImageDimensionsAttr(options?.imageWidth, options?.imageHeight);
  const spacedImageDimensions = imageDimensions ? ` ${imageDimensions}` : "";

  // CSS は epub-builder.ts 側で外部 style.css として1回だけ同梱するため、インライン埋め込みは行わない
  const html = template.layoutHtml
    .replaceAll("{chapter_title}", chapterTitle)
    .replaceAll("{image_filename}", imagePath)
    .replaceAll(" {image_dimensions}", spacedImageDimensions)
    .replaceAll("{image_dimensions}", spacedImageDimensions)
    .replaceAll("{caption_html}", captionHtml)
    .replaceAll("{post_url}", postUrl);

  // 生成したHTMLがXHTMLとして有効かを検証（ログ出力のみ、処理は継続）
  const isValid = validateXhtml(html);
  logger.debug("チャプターHTMLを生成しました", {
    itemId: item.id,
    isValidXhtml: isValid,
    captionLength: item.caption?.length ?? 0,
  });

  return html;
}
