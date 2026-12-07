/**
 * @file React TSX コンポーネントを用いて EPUB 各章の XHTML マークアップとスタイルを生成するレンダラー。
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import * as React from "react";
import { parseHTML } from "linkedom";
import { getLogger } from "@/lib/logger";
import { renderJsxToStaticMarkup } from "./jsx-renderer";

const logger = getLogger("epub.template-renderer");

/**
 * EPUB 章内に配置する 1 枚の画像情報。
 */
export interface ChapterImage {
  /** 画像のファイル URL（file://...）またはパス */
  src: string;
  /** 出力画像の横幅（px・任意） */
  width?: number;
  /** 出力画像の高さ（px・任意） */
  height?: number;
}

/**
 * EPUB 章 HTML レンダリング時の入力パラメータ。
 */
export interface RenderChapterHtmlInput {
  /** プレースホルダー展開済みの章タイトル */
  title: string;
  /** 章に含める画像一覧（1枚目〜N枚目） */
  images: readonly ChapterImage[];
  /** 投稿キャプション本文（任意） */
  caption?: string;
  /** 元の Instagram 投稿 URL */
  postUrl: string;
}

/**
 * EPUB レイアウト CSS を格納する `book_layout` ディレクトリの配置パスを解決する。
 */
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
 * `book_layout/layout.css` から EPUB 共通スタイルシートを読み込みます。
 */
export async function loadLayoutCss(): Promise<string> {
  const layoutCssPath = path.join(getLayoutDir(), "layout.css");
  return readFile(layoutCssPath, "utf-8");
}

/**
 * 改行を含むテキストを `<br />` 要素付きの React ノード配列へ安全に変換します。
 */
function renderMultilineText(text: string): React.ReactNode[] {
  const lines = text.split("\n");
  return lines.map((line, index) => (
    <React.Fragment key={index}>
      {index > 0 ? <br /> : null}
      {line}
    </React.Fragment>
  ));
}

/**
 * <img> に付与する width / height 属性値を検証・正規化します。
 * いずれかが未指定または正の有限数でない場合はアスペクト比崩れを防ぐため両方省略します。
 */
function resolveImageDimensions(
  width?: number,
  height?: number,
): { width: number; height: number } | undefined {
  if (
    width === undefined ||
    height === undefined ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  ) {
    return undefined;
  }
  const roundedWidth = Math.round(width);
  const roundedHeight = Math.round(height);
  if (roundedWidth <= 0 || roundedHeight <= 0) {
    return undefined;
  }
  return { width: roundedWidth, height: roundedHeight };
}

/**
 * 1 枚分の章画像を表す `<img>` 要素を構築します。
 */
function renderChapterImage(image: ChapterImage): React.ReactElement {
  const dimensions = resolveImageDimensions(image.width, image.height);
  return <img src={image.src} alt="Instagram Post Image" {...dimensions} />;
}

/**
 * 1投稿分の EPUB 章本文（1枚目タイトル+画像、2枚目以降改ページ画像、末尾キャプション+元投稿リンク）を表す JSX 要素を構築します。
 */
export function buildChapterDocumentElement({
  title,
  images,
  caption,
  postUrl,
}: RenderChapterHtmlInput): React.ReactElement {
  const [firstImage, ...subsequentImages] = images;
  const captionText = caption ?? "";

  return (
    <>
      <h1>{title}</h1>
      {firstImage ? renderChapterImage(firstImage) : null}
      {subsequentImages.map((image, index) => (
        <div key={index} className="carousel-page">
          {renderChapterImage(image)}
        </div>
      ))}
      <p className="caption">{renderMultilineText(captionText)}</p>
      <p className="post-link">
        <a href={postUrl}>Instagramで元の投稿を見る</a>
      </p>
    </>
  );
}

/**
 * 生成した章 HTML フラグメントが XHTML として有効かを検証します。
 */
function validateXhtmlFragment(html: string): boolean {
  try {
    const wrapped = `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><body>${html}</body></html>`;
    const { document } = parseHTML(wrapped);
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

/**
 * 1投稿分の EPUB 章本文 HTML を TSX コンポーネントから安全にレンダリングします。
 */
export async function renderChapterHtml(input: RenderChapterHtmlInput): Promise<string> {
  const element = buildChapterDocumentElement(input);
  const html = await renderJsxToStaticMarkup(element);

  validateXhtmlFragment(html);

  return html;
}
