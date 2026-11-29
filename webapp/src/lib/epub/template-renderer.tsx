/**
 * @file React TSX コンポーネントを用いて EPUB 各章の XHTML マークアップとスタイルを生成するレンダラー。
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import * as React from "react";
import { parseHTML } from "linkedom";
import { renderJsxToStaticMarkup } from "@/lib/epub/jsx-renderer";
import { getLogger } from "@/lib/logger";

const logger = getLogger("epub.template-renderer");

/**
 * EPUB 章 HTML レンダリング時の入力パラメータ。
 */
export interface RenderChapterHtmlInput {
  /** プレースホルダー展開済みの章タイトル */
  title: string;
  /** 章に含める画像パス一覧（1枚目〜N枚目） */
  imagePaths: readonly string[];
  /** 投稿キャプション本文（任意） */
  caption?: string;
  /** 元の Instagram 投稿 URL */
  postUrl: string;
}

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
 * 1投稿分の EPUB 章本文（1枚目タイトル+画像、2枚目以降改ページ画像、末尾キャプション+元投稿リンク）を表す JSX 要素を構築します。
 */
export function buildChapterDocumentElement({
  title,
  imagePaths,
  caption,
  postUrl,
}: RenderChapterHtmlInput): React.ReactElement {
  const [firstImage, ...subsequentImages] = imagePaths;
  const captionText = caption ?? "";

  return (
    <>
      <h1>{title}</h1>
      {firstImage ? <img src={firstImage} alt="Instagram Post Image" /> : null}
      {subsequentImages.map((imagePath, index) => (
        <div key={index} className="carousel-page">
          <img src={imagePath} alt="Instagram Post Image" />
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
