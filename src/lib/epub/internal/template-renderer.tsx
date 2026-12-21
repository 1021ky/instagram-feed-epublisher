/**
 * @file React TSX コンポーネントを用いて固定レイアウト EPUB の写真ページ・キャプションページ XHTML とスタイルを生成するレンダラー。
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
 * EPUB ページ内に配置する 1 枚の画像情報。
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
 * 固定レイアウト写真ページのレンダリング入力パラメータ。
 */
export interface RenderPhotoPageInput {
  /** 代替テキスト（alt）生成に用いる投稿タイトル */
  title: string;
  /** 配置する画像情報 */
  image: ChapterImage;
  /** 投稿内での画像連番（0 始まり） */
  imageIndex: number;
  /** 投稿内の総画像枚数 */
  totalImages: number;
}

/**
 * 固定レイアウトキャプションページのレンダリング入力パラメータ。
 */
export interface RenderCaptionPageInput {
  /** 1 ページ目の見出しに表示する章タイトル */
  title: string;
  /** 当該ページ分のキャプション本文（空文字時は本文段落を省略） */
  caption: string;
  /** 元の Instagram 投稿 URL */
  postUrl: string;
  /** タイトル見出し `<h1>` を表示するか（1 ページ目のみ true） */
  showTitle: boolean;
  /** 元投稿リンクを表示するか（最終ページのみ true） */
  showPostLink: boolean;
}

/**
 * EPUB レイアウト CSS・テンプレートを格納する `book_layout` ディレクトリの配置パスを解決します。
 */
export function getLayoutDir(): string {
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
 * アプリ固有の EPUB テンプレートディレクトリ（`book_layout/templates`）のパスを返します。
 */
export function getLayoutTemplatesDir(): string {
  return path.join(getLayoutDir(), "templates");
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
 * アクセシビリティ基準に沿った画像ごとの意味ある代替テキストを生成します。
 */
export function buildImageAltText(title: string, imageIndex: number, totalImages: number): string {
  const trimmedTitle = title.trim() || "投稿";
  if (totalImages > 1) {
    return `${trimmedTitle} の写真（${imageIndex + 1}/${totalImages}）`;
  }
  return `${trimmedTitle} の写真`;
}

/**
 * 1 枚分の固定レイアウト写真ページを表す JSX 要素を構築します。
 */
export function buildPhotoPageElement({
  title,
  image,
  imageIndex,
  totalImages,
}: RenderPhotoPageInput): React.ReactElement {
  const dimensions = resolveImageDimensions(image.width, image.height);
  const alt = buildImageAltText(title, imageIndex, totalImages);

  return (
    <div className="photo-page">
      <div className="photo-frame">
        <img className="photo-image" src={image.src} alt={alt} {...dimensions} />
      </div>
    </div>
  );
}

/**
 * 1 ページ分の固定レイアウトキャプションページを表す JSX 要素を構築します。
 */
export function buildCaptionPageElement({
  title,
  caption,
  postUrl,
  showTitle,
  showPostLink,
}: RenderCaptionPageInput): React.ReactElement {
  return (
    <div className="caption-page">
      {showTitle ? <h1 className="caption-title">{title}</h1> : null}
      {caption.length > 0 ? <p className="caption">{renderMultilineText(caption)}</p> : null}
      {showPostLink ? (
        <p className="post-link">
          <a href={postUrl}>Instagramで元の投稿を見る</a>
        </p>
      ) : null}
    </div>
  );
}

/**
 * 生成したページ HTML フラグメントが XHTML として有効かを検証します。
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
 * 1 枚分の固定レイアウト写真ページ HTML を TSX コンポーネントから安全にレンダリングします。
 */
export async function renderPhotoPageHtml(input: RenderPhotoPageInput): Promise<string> {
  const element = buildPhotoPageElement(input);
  const html = await renderJsxToStaticMarkup(element);
  validateXhtmlFragment(html);
  return html;
}

/**
 * 固定レイアウト前付け・後付けページ（まえがき・あとがき）のレンダリング入力パラメータ。
 */
export interface RenderEditorialPageInput {
  /** 1 ページ目の見出しに表示するタイトル */
  title: string;
  /** 当該ページ分の本文テキスト */
  text: string;
  /** タイトル見出し `<h1>` を表示するか（1 ページ目のみ true） */
  showTitle: boolean;
}

/**
 * 固定レイアウト著者紹介ページのレンダリング入力パラメータ。
 */
export interface RenderAuthorIntroPageInput {
  /** 当該ページ分の著者紹介文テキスト */
  text: string;
  /** 見出し `<h1>著者紹介</h1>` を表示するか（1 ページ目のみ true） */
  showTitle: boolean;
  /** 著者ヘッダー（アイコン・著者名・URL・連絡先）を表示するか（1 ページ目のみ true） */
  showAuthorHeader: boolean;
  /** 著者名（任意） */
  author?: string;
  /** 連絡先（任意） */
  contact?: string;
  /** Instagram URL（任意） */
  instagramUrl?: string;
  /** プロフィールアイコン画像の file:// URL（未設定時は省略） */
  avatarSrc?: string;
}

/**
 * 安全な http/https URL かどうかを判定する。
 */
function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * まえがき・あとがきページの JSX 要素を構築します。
 */
export function buildEditorialPageElement({
  title,
  text,
  showTitle,
}: RenderEditorialPageInput): React.ReactElement {
  return (
    <div className="editorial-page">
      {showTitle ? <h1 className="caption-title">{title}</h1> : null}
      {text.length > 0 ? <p className="caption">{renderMultilineText(text)}</p> : null}
    </div>
  );
}

/**
 * 著者紹介ページの JSX 要素を構築します。
 */
export function buildAuthorIntroPageElement({
  text,
  showTitle,
  showAuthorHeader,
  author,
  contact,
  instagramUrl,
  avatarSrc,
}: RenderAuthorIntroPageInput): React.ReactElement {
  const trimmedAuthor = author?.trim() ?? "";
  const trimmedContact = contact?.trim() ?? "";
  const trimmedInstagramUrl = instagramUrl?.trim() ?? "";
  const hasMeta = Boolean(trimmedAuthor || trimmedContact || trimmedInstagramUrl);
  const shouldRenderHeader = showAuthorHeader && (Boolean(avatarSrc) || hasMeta);
  const avatarAlt = trimmedAuthor
    ? `${trimmedAuthor}のプロフィールアイコン`
    : "著者のプロフィールアイコン";

  return (
    <div className="editorial-page author-intro-page">
      {showTitle ? <h1 className="caption-title">著者紹介</h1> : null}
      {shouldRenderHeader ? (
        <div className="author-profile">
          {avatarSrc ? (
            <img
              className="author-avatar"
              src={avatarSrc}
              alt={avatarAlt}
              width={140}
              height={140}
            />
          ) : null}
          {hasMeta ? (
            <div className="author-meta">
              {trimmedAuthor ? <p className="author-name">{trimmedAuthor}</p> : null}
              {trimmedInstagramUrl ? (
                <p className="author-detail">
                  {isHttpUrl(trimmedInstagramUrl) ? (
                    <a href={trimmedInstagramUrl}>{trimmedInstagramUrl}</a>
                  ) : (
                    trimmedInstagramUrl
                  )}
                </p>
              ) : null}
              {trimmedContact ? <p className="author-detail">{trimmedContact}</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {text.length > 0 ? <p className="caption">{renderMultilineText(text)}</p> : null}
    </div>
  );
}

/**
 * 1 ページ分の固定レイアウトキャプションページ HTML を TSX コンポーネントから安全にレンダリングします。
 */
export async function renderCaptionPageHtml(input: RenderCaptionPageInput): Promise<string> {
  const element = buildCaptionPageElement(input);
  const html = await renderJsxToStaticMarkup(element);
  validateXhtmlFragment(html);
  return html;
}

/**
 * 1 ページ分のまえがき・あとがきページ HTML を TSX コンポーネントから安全にレンダリングします。
 */
export async function renderEditorialPageHtml(input: RenderEditorialPageInput): Promise<string> {
  const element = buildEditorialPageElement(input);
  const html = await renderJsxToStaticMarkup(element);
  validateXhtmlFragment(html);
  return html;
}

/**
 * 1 ページ分の著者紹介ページ HTML を TSX コンポーネントから安全にレンダリングします。
 */
export async function renderAuthorIntroPageHtml(
  input: RenderAuthorIntroPageInput,
): Promise<string> {
  const element = buildAuthorIntroPageElement(input);
  const html = await renderJsxToStaticMarkup(element);
  validateXhtmlFragment(html);
  return html;
}
