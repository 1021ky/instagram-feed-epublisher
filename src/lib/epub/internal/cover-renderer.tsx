/**
 * @file Satoriとsharpを使ってJPG表紙を高速・軽量に生成する表紙レンダラー。
 *
 * 本ファイルの JSX はブラウザ DOM や EPUB XHTML ではなく、Satori + sharp により
 * ラスタライズされた静止 JPEG 画像（`cover.jpg`）として出力される。
 * 将来装飾用 `<img>` 等を追加した際に意味のない `alt` や `oxlint-disable` ノイズが生じるのを避けるため、
 * `.oxlintrc.json` では本ファイルのみ `jsx-a11y` 静的検査の対象外としている。
 */
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import React from "react";
import satori from "satori";
import sharp, { type Metadata as SharpMetadata } from "sharp";
import { getLogger } from "@/lib/logger";
import { COVER_IMAGE_MAX_BYTES, EpubRequestValidationError } from "../epub-request.schema";
import { resolveCoverTheme } from "../themes";
import type { CoverThemeId, EpubMetadata } from "../types";
import { COVER_DIMENSIONS } from "./page-layout";

const logger = getLogger("epub.cover-renderer");

/** 白・明るい背景の表紙が一覧画面の白地背景に溶け込むのを防ぐための枠線対象テーマ */
const LIGHT_COVER_BORDER_THEMES = new Set<CoverThemeId>(["white", "ivory"]);

/** 明るい表紙テーマへ適用する 4px の淡灰色枠線スタイル */
const LIGHT_COVER_BORDER_STYLE = "4px solid #d1d5db";

/** カスタム表紙画像の許可フォーマット（sharp が返す `metadata().format`） */
const ALLOWED_CUSTOM_COVER_FORMATS = new Set(["jpeg", "png", "webp"]);

/** カスタム表紙画像の最小寸法（px・1:1.6） */
const CUSTOM_COVER_MIN_WIDTH = 1400;
const CUSTOM_COVER_MIN_HEIGHT = 2240;

/** カスタム表紙画像の最大寸法（px・1:1.6） */
const CUSTOM_COVER_MAX_WIDTH = 3200;
const CUSTOM_COVER_MAX_HEIGHT = 5120;

/** カスタム表紙画像の Data URL 形式パターン */
const CUSTOM_COVER_DATA_URL_PATTERN =
  /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

/** 透過 PNG / WebP を JPEG へ正規化する際の白背景色 */
const CUSTOM_COVER_FLATTEN_BACKGROUND = "#ffffff";

/**
 * 表紙カードの左右・下端へ適用する輪郭枠線スタイル（明るい背景用／暗い背景用）。
 *
 * Why not:
 * - Satori の `boxShadow` は巨大な SVG `<filter><feGaussianBlur>` を生成し、
 *   1600x2560 解像度の `sharp`（`librsvg`）ラスタライズを数倍遅くするため採用せず、
 *   フィルタを発生させない薄い枠線でカードの輪郭を表現する。
 */
const LIGHT_CARD_BORDER_STYLE = "2px solid rgba(15, 23, 42, 0.12)";
const DARK_CARD_BORDER_STYLE = "2px solid rgba(255, 255, 255, 0.12)";

/**
 * 表紙 JPEG の圧縮品質（1–100）。
 * 従来の 90 ではファイルサイズが過剰になる一方、75 以下ではタイトル文字の輪郭に
 * JPEG ノイズが目立ちやすいため、視認性と軽量化のバランスを取って 80 としている。
 */
export const COVER_JPEG_QUALITY = 80;

/**
 * 表紙生成用にメモリへ読み込んだ日本語フォントデータ。
 */
export interface LoadedFonts {
  bold: ArrayBuffer;
  regular: ArrayBuffer;
}

/**
 * Satori に渡す日本語フォント設定。
 */
type SatoriFontConfig = Array<{
  name: string;
  data: ArrayBuffer;
  weight: 400 | 700;
  style: "normal";
}>;

let fontCache: LoadedFonts | null = null;

/** 変更されない Satori フォント情報をレンダリング間で再利用するキャッシュ */
let satoriFontCache: SatoriFontConfig | null = null;

/**
 * フォントファイルの配置パスを解決します。
 */
export function resolveFontPath(fontFileName: string): string {
  const candidates = [
    path.resolve(process.cwd(), "public", "fonts", fontFileName),
    path.resolve(process.cwd(), "public", "fonts", fontFileName),
  ];
  for (const candidate of candidates) {
    if (existsSync(/*turbopackIgnore: true*/ candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

/**
 * 表紙生成に必要なフォントバイナリをロードします（インメモリキャッシュ対応）。
 */
export async function loadFonts(): Promise<LoadedFonts> {
  if (fontCache) {
    return fontCache;
  }

  const boldPath = resolveFontPath("NotoSansJP-Bold.woff2");
  const regularPath = resolveFontPath("NotoSansJP-Regular.woff2");

  logger.debug("Loading font files", { boldPath, regularPath });

  const [boldBuffer, regularBuffer] = await Promise.all([
    readFile(/*turbopackIgnore: true*/ boldPath),
    readFile(/*turbopackIgnore: true*/ regularPath),
  ]);

  fontCache = {
    bold: boldBuffer.buffer.slice(
      boldBuffer.byteOffset,
      boldBuffer.byteOffset + boldBuffer.byteLength,
    ),
    regular: regularBuffer.buffer.slice(
      regularBuffer.byteOffset,
      regularBuffer.byteOffset + regularBuffer.byteLength,
    ),
  };

  logger.info("Fonts loaded and cached in memory");
  return fontCache;
}

/**
 * テスト用: フォントキャッシュを更新またはリセットします。
 */
export function setFontCache(fonts: LoadedFonts | null): void {
  fontCache = fonts;
  satoriFontCache = null;
}

/**
 * 読み込み済みフォントから Satori 用設定を構築し、次回以降に再利用します。
 */
function getSatoriFontConfig(fonts: LoadedFonts): SatoriFontConfig {
  if (!satoriFontCache) {
    satoriFontCache = [
      {
        name: "Noto Sans JP",
        data: fonts.bold,
        weight: 700,
        style: "normal",
      },
      {
        name: "Noto Sans JP",
        data: fonts.regular,
        weight: 400,
        style: "normal",
      },
    ];
  }
  return satoriFontCache;
}

/**
 * 表紙用のReact要素（JSX）を組み立てます。
 */
export function buildCoverElement(
  metadata: EpubMetadata,
  themeId?: CoverThemeId,
): React.ReactElement {
  const title = metadata.title || "Instagram Feed";
  const subtitle = metadata.subtitle || "";
  const author = metadata.author || "";
  const instagramUrl = metadata.instagramUrl || "";
  const resolvedThemeId = themeId ?? metadata.coverTheme;
  const theme = resolveCoverTheme(resolvedThemeId);
  const isLightTheme = LIGHT_COVER_BORDER_THEMES.has(theme.id);
  const borderStyle = isLightTheme ? LIGHT_COVER_BORDER_STYLE : undefined;
  const cardBorderStyle = isLightTheme ? LIGHT_CARD_BORDER_STYLE : DARK_CARD_BORDER_STYLE;

  return (
    <div
      lang="ja-JP"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        width: `${COVER_DIMENSIONS.width}px`,
        height: `${COVER_DIMENSIONS.height}px`,
        backgroundColor: theme.pageBackground,
        fontFamily: "Noto Sans JP",
        boxSizing: "border-box",
        ...(borderStyle ? { border: borderStyle } : {}),
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: "1240px",
          boxSizing: "border-box",
          backgroundImage: theme.cardBackground,
          borderRadius: "32px",
          padding: "112px",
          borderTop: `16px solid ${theme.accentColor}`,
          borderRight: cardBorderStyle,
          borderBottom: cardBorderStyle,
          borderLeft: cardBorderStyle,
        }}
      >
        <div
          style={{
            width: "160px",
            height: "12px",
            borderRadius: "999px",
            backgroundColor: theme.accentColor,
            marginBottom: "52px",
          }}
        />
        <h1
          style={{
            margin: "0 0 32px 0",
            fontSize: "76px",
            lineHeight: 1.15,
            fontWeight: 700,
            color: theme.textColor,
            letterSpacing: theme.titleLetterSpacing ?? "0.02em",
            wordBreak: "break-word",
          }}
        >
          {title}
        </h1>
        {subtitle ? (
          <p
            style={{
              margin: "0 0 48px 0",
              fontSize: "38px",
              lineHeight: 1.45,
              color: theme.metaColor,
              fontWeight: 400,
              wordBreak: "break-word",
            }}
          >
            {subtitle}
          </p>
        ) : null}
        {author ? (
          <p
            style={{
              margin: "0 0 16px 0",
              fontSize: "30px",
              color: theme.metaColor,
              fontWeight: 400,
              wordBreak: "break-word",
            }}
          >
            {author}
          </p>
        ) : null}
        {instagramUrl ? (
          <p
            style={{
              margin: "0",
              fontSize: "30px",
              color: theme.metaColor,
              fontWeight: 400,
              wordBreak: "break-word",
            }}
          >
            {instagramUrl}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Satoriを使って表紙のSVG文字列を生成します。
 */
export async function renderCoverSvg(
  metadata: EpubMetadata,
  themeId?: CoverThemeId,
): Promise<string> {
  const fonts = await loadFonts();
  const element = buildCoverElement(metadata, themeId);

  return await satori(element, {
    width: COVER_DIMENSIONS.width,
    height: COVER_DIMENSIONS.height,
    fonts: getSatoriFontConfig(fonts),
  });
}

/**
 * カスタム表紙画像の Base64 Data URL を検証・デコードし、`sharp` で
 * 形式・容量・比率（1:1.6 厳密）・解像度範囲（1400×2240〜3200×5120）を再検証のうえ
 * EXIF 除去・sRGB 正規化済みの `1600×2560` JPEG として書き出します。
 *
 * 外部 URL 取得は行わず（SSRF 回避）、Data URL の Base64 本文はログへ記録しません。
 */
async function renderCustomCoverJpg(coverImageDataUrl: string, outputDir: string): Promise<string> {
  const match = CUSTOM_COVER_DATA_URL_PATTERN.exec(coverImageDataUrl);
  if (!match?.[1]) {
    throw new EpubRequestValidationError("画像フォーマットはJPEG・PNG・WebPにしてください。");
  }

  const rawBuffer = Buffer.from(match[1], "base64");
  if (rawBuffer.byteLength === 0) {
    throw new EpubRequestValidationError("画像フォーマットはJPEG・PNG・WebPにしてください。");
  }
  if (rawBuffer.byteLength > COVER_IMAGE_MAX_BYTES) {
    throw new EpubRequestValidationError("画像サイズは5MB以下にしてください。");
  }

  let metadata: SharpMetadata;
  try {
    metadata = await sharp(rawBuffer).metadata();
  } catch {
    throw new EpubRequestValidationError("画像フォーマットはJPEG・PNG・WebPにしてください。");
  }

  if (!metadata.format || !ALLOWED_CUSTOM_COVER_FORMATS.has(metadata.format)) {
    throw new EpubRequestValidationError("画像フォーマットはJPEG・PNG・WebPにしてください。");
  }

  const rawWidth = metadata.width ?? 0;
  const rawHeight = metadata.height ?? 0;
  const swapsAxes =
    metadata.orientation === 5 ||
    metadata.orientation === 6 ||
    metadata.orientation === 7 ||
    metadata.orientation === 8;
  const effectiveWidth = swapsAxes ? rawHeight : rawWidth;
  const effectiveHeight = swapsAxes ? rawWidth : rawHeight;

  const violations: string[] = [];
  if (effectiveWidth <= 0 || effectiveHeight <= 0 || effectiveWidth * 8 !== effectiveHeight * 5) {
    violations.push("画像は横1 : 縦1.6の比率にしてください。");
  }
  if (
    effectiveWidth < CUSTOM_COVER_MIN_WIDTH ||
    effectiveWidth > CUSTOM_COVER_MAX_WIDTH ||
    effectiveHeight < CUSTOM_COVER_MIN_HEIGHT ||
    effectiveHeight > CUSTOM_COVER_MAX_HEIGHT
  ) {
    violations.push("画像解像度は1400 × 2240px〜3200 × 5120pxの範囲にしてください。");
  }
  if (violations.length > 0) {
    throw new EpubRequestValidationError(violations.join("\n"));
  }

  const jpegBuffer = await sharp(rawBuffer)
    .rotate()
    .flatten({ background: CUSTOM_COVER_FLATTEN_BACKGROUND })
    .resize(COVER_DIMENSIONS.width, COVER_DIMENSIONS.height, { fit: "fill" })
    .toColourspace("srgb")
    .jpeg({ quality: COVER_JPEG_QUALITY, mozjpeg: true })
    .toBuffer();

  const coverPath = path.join(outputDir, "cover.jpg");
  await writeFile(coverPath, jpegBuffer);
  logger.info("Custom cover JPEG written successfully", {
    size: jpegBuffer.length,
    width: COVER_DIMENSIONS.width,
    height: COVER_DIMENSIONS.height,
  });
  return coverPath;
}

/**
 * Satori と sharp（カスタム画像指定時は sharp 再検証・正規化）を使って表紙画像（JPG）を生成します。
 */
export async function renderCoverJpg(
  metadata: EpubMetadata,
  outputDir: string,
  themeId?: CoverThemeId,
  coverImageDataUrl?: string,
): Promise<string> {
  if (coverImageDataUrl) {
    return renderCustomCoverJpg(coverImageDataUrl, outputDir);
  }

  logger.debug("Rendering cover SVG with Satori", { title: metadata.title, themeId });
  const svg = await renderCoverSvg(metadata, themeId);

  logger.debug("Rasterizing cover SVG to JPEG with sharp");
  const jpegBuffer = await sharp(Buffer.from(svg))
    .toColourspace("srgb")
    .jpeg({ quality: COVER_JPEG_QUALITY, mozjpeg: true })
    .toBuffer();

  const coverPath = path.join(outputDir, "cover.jpg");
  await writeFile(coverPath, jpegBuffer);
  logger.info("Cover JPEG written successfully", { coverPath, size: jpegBuffer.length });
  return coverPath;
}
