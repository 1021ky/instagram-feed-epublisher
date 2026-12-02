/**
 * @file EPUB 同梱用メディア画像のダウンロードおよび最適化（リサイズ・JPEG再圧縮）処理。
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { resolveMediaDisplayUrl } from "@/lib/instagram/media-resolver";
import type { InstagramMedia } from "@/lib/instagram/types";
import { getLogger } from "@/lib/logger";

const logger = getLogger("epub.media-downloader");

/**
 * 本文画像リサイズ時の長辺上限（px）。
 * 1080px 以下では縦長投稿（1080×1350 等）の Retina 画面での精細さが落ちる一方、
 * 無制限や 1600px 以上ではリーダーのデコード負荷と EPUB 容量が増大するため 1200px としている。
 */
export const MAX_IMAGE_DIMENSION = 1200;

/**
 * 本文画像 JPEG の圧縮品質（1–100）。
 * 90 以上では電子書籍リーダー上の見た目差に対してファイルサイズが過剰に増える一方、
 * 75 以下では写真細部や文字入り画像に JPEG ノイズが目立ちやすいため、画質と軽量化のバランスを取って 80 としている。
 */
export const IMAGE_JPEG_QUALITY = 80;

const JPEG_FLATTEN_BACKGROUND = "#ffffff";

/**
 * ダウンロード・最適化後のメディアファイル情報。
 */
export type DownloadedMedia = {
  filePath: string;
  width?: number;
  height?: number;
};

/**
 * 画像最適化処理の結果（最適化失敗時は元画像バッファのみ返却）。
 */
type OptimizedImageResult = {
  buffer: Buffer;
  width?: number;
  height?: number;
};

/**
 * 取得した画像バッファを EPUB 表示向けにリサイズ・JPEG 再圧縮する。
 *
 * Why not:
 * - sharp 変換失敗時に例外で EPUB 生成全体を中断する案は採らず、
 *   1 件の特殊フォーマット画像で書籍生成全体が失敗するリスクを避けるため元画像へフォールバックする。
 */
async function optimizeMediaImage(buffer: Buffer, itemId: string): Promise<OptimizedImageResult> {
  try {
    const { data, info } = await sharp(buffer)
      // EXIF 削除前に向きをピクセルへ焼き込み、回転した写真の横倒しを防ぐ
      .rotate()
      .resize(MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION, {
        fit: "inside",
        withoutEnlargement: true,
      })
      // 透過 PNG やデモ SVG のアルファ領域が JPEG 変換で黒塗りになるのを防ぐ
      .flatten({ background: JPEG_FLATTEN_BACKGROUND })
      .jpeg({ quality: IMAGE_JPEG_QUALITY, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });

    return {
      buffer: data,
      width: info.width,
      height: info.height,
    };
  } catch (error) {
    logger.warn("画像の最適化に失敗したため元画像をそのまま保存します", {
      itemId,
      originalSize: buffer.length,
      error: error instanceof Error ? error.message : String(error),
    });
    return { buffer };
  }
}

/**
 * Instagram メディア画像を取得・最適化してローカルに保存する。
 */
export async function downloadMedia(
  item: InstagramMedia,
  outputDir: string,
): Promise<DownloadedMedia> {
  const url = resolveMediaDisplayUrl(item);
  if (!url) {
    logger.error("Media image URL not found", {
      itemId: item.id,
      mediaType: item.media_type,
    });
    throw new Error(`画像のURLが見つかりません: ${item.id}`);
  }

  const response = await fetch(url);
  if (!response.ok) {
    logger.error("Media image fetch failed", {
      itemId: item.id,
      status: response.status,
    });
    throw new Error(`画像の取得に失敗しました: ${response.status}`);
  }

  const rawBuffer = Buffer.from(await response.arrayBuffer());
  const optimized = await optimizeMediaImage(rawBuffer, item.id);
  const filePath = path.join(outputDir, `${item.id}.jpg`);
  await writeFile(filePath, optimized.buffer);

  return {
    filePath,
    ...(optimized.width !== undefined && optimized.height !== undefined
      ? { width: optimized.width, height: optimized.height }
      : {}),
  };
}
