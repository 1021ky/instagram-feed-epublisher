/**
 * @file カスタム表紙画像のフォーマット（拡張子・MIME・マジックバイト）・容量・縦横比・解像度の一括検証と、
 * ブラウザ `<canvas>` による `1600×2560` JPEG Data URL 事前正規化を提供する純粋モデル。
 */

/** カスタム表紙画像のサポート形式 */
export type SupportedCoverImageFormat = "jpeg" | "png" | "webp";

/** カスタム表紙画像のピクセル寸法 */
export interface CoverImageDimensions {
  /** 横幅（px） */
  width: number;
  /** 高さ（px） */
  height: number;
}

/** カスタム表紙画像の属性検証入力 */
export interface CoverValidationInput {
  /** 拡張子から判定された形式（非対応時は `null`） */
  extensionFormat: SupportedCoverImageFormat | null;
  /** MIME タイプから判定された形式（非対応時は `null`） */
  mimeFormat: SupportedCoverImageFormat | null;
  /** 先頭マジックバイトから判定された形式（非対応時は `null`） */
  magicFormat: SupportedCoverImageFormat | null;
  /** ファイルサイズ（byte） */
  sizeBytes: number;
  /** 画像のピクセル寸法（取得不可時は `null`） */
  dimensions: CoverImageDimensions | null;
}

/** カスタム表紙画像の最大ファイルサイズ（5MB） */
export const CUSTOM_COVER_MAX_BYTES = 5 * 1024 * 1024;
/** カスタム表紙画像の最小横幅（px） */
export const CUSTOM_COVER_MIN_WIDTH = 1400;
/** カスタム表紙画像の最小高さ（px） */
export const CUSTOM_COVER_MIN_HEIGHT = 2240;
/** カスタム表紙画像の最大横幅（px） */
export const CUSTOM_COVER_MAX_WIDTH = 3200;
/** カスタム表紙画像の最大高さ（px） */
export const CUSTOM_COVER_MAX_HEIGHT = 5120;
/** 事前正規化後の表紙画像横幅（px） */
export const CUSTOM_COVER_TARGET_WIDTH = 1600;
/** 事前正規化後の表紙画像高さ（px） */
export const CUSTOM_COVER_TARGET_HEIGHT = 2560;
/** 事前正規化時の JPEG 圧縮品質 */
export const CUSTOM_COVER_JPEG_QUALITY = 0.85;

/** 表紙アップローダーの主要ガイド文言 */
export const CUSTOM_COVER_GUIDE_TEXT =
  "横1 : 縦1.6の縦長画像（推奨: 1600 × 2560px ／ JPEG・PNG・WebP・5MB以下）";
/** 表紙アップローダーの補助解像度ガイド文言 */
export const CUSTOM_COVER_RESOLUTION_HINT = "対応解像度: 1400 × 2240px〜3200 × 5120px";

/** フォーマット不一致エラー文言 */
export const CUSTOM_COVER_FORMAT_ERROR = "画像フォーマットはJPEG・PNG・WebPにしてください。";
/** ファイル容量超過エラー文言 */
export const CUSTOM_COVER_SIZE_ERROR = "画像サイズは5MB以下にしてください。";
/** 縦横比不一致エラー文言 */
export const CUSTOM_COVER_RATIO_ERROR = "画像は横1 : 縦1.6の比率にしてください。";
/** 解像度範囲外エラー文言 */
export const CUSTOM_COVER_RESOLUTION_ERROR =
  "画像解像度は1400 × 2240px〜3200 × 5120pxの範囲にしてください。";
/** カスタム表紙モード選択中に画像未選択で生成を実行した際のエラー文言 */
export const CUSTOM_COVER_REQUIRED_ERROR = "カスタム表紙画像を選択してください。";

/**
 * ファイル名拡張子から対応画像フォーマットを判定する。
 */
export function resolveCoverFormatFromExtension(
  fileName: string,
): SupportedCoverImageFormat | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return "jpeg";
  }
  if (lower.endsWith(".png")) {
    return "png";
  }
  if (lower.endsWith(".webp")) {
    return "webp";
  }
  return null;
}

/**
 * MIME タイプから対応画像フォーマットを判定する。
 */
export function resolveCoverFormatFromMime(mimeType: string): SupportedCoverImageFormat | null {
  switch (mimeType.trim().toLowerCase()) {
    case "image/jpeg":
      return "jpeg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return null;
  }
}

/**
 * ファイル先頭バイト列（マジックバイト）から画像フォーマットを判定する。
 */
export function detectCoverFormatFromMagicBytes(
  bytes: Uint8Array,
): SupportedCoverImageFormat | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

/**
 * 拡張子・MIME・マジックバイト・容量・比率・解像度の全条件を一括検証し、
 * 違反したすべてのエラーメッセージ配列を返します。
 */
export function validateCoverAttributes(input: CoverValidationInput): string[] {
  const errors: string[] = [];

  const isFormatConsistent =
    input.extensionFormat !== null &&
    input.mimeFormat !== null &&
    input.magicFormat !== null &&
    input.extensionFormat === input.mimeFormat &&
    input.mimeFormat === input.magicFormat;

  if (!isFormatConsistent) {
    errors.push(CUSTOM_COVER_FORMAT_ERROR);
  }

  if (input.sizeBytes > CUSTOM_COVER_MAX_BYTES) {
    errors.push(CUSTOM_COVER_SIZE_ERROR);
  }

  if (input.dimensions !== null) {
    const { width, height } = input.dimensions;
    const isValidRatio =
      Number.isInteger(width) &&
      Number.isInteger(height) &&
      width > 0 &&
      height > 0 &&
      width * 8 === height * 5;
    if (!isValidRatio) {
      errors.push(CUSTOM_COVER_RATIO_ERROR);
    }

    const isInResolutionRange =
      width >= CUSTOM_COVER_MIN_WIDTH &&
      width <= CUSTOM_COVER_MAX_WIDTH &&
      height >= CUSTOM_COVER_MIN_HEIGHT &&
      height <= CUSTOM_COVER_MAX_HEIGHT;
    if (!isInResolutionRange) {
      errors.push(CUSTOM_COVER_RESOLUTION_ERROR);
    }
  }

  return errors;
}

/**
 * 複数の表紙検証エラーメッセージを `・` 箇条書き文字列へ整形する。
 */
export function formatCoverErrorBullets(errors: readonly string[]): string {
  return errors.map((message) => `・${message}`).join("\n");
}

/**
 * ブラウザ環境で `File` から画像のピクセル寸法（EXIF 回転考慮）を取得する。
 */
export async function readCoverImageDimensions(file: File): Promise<CoverImageDimensions | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      const dimensions = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return dimensions;
    } catch {
      return null;
    }
  }

  if (typeof Image === "undefined" || typeof URL.createObjectURL !== "function") {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<CoverImageDimensions | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = () => resolve(null);
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * アップロードされた表紙 `File` を一括検証し、すべての違反メッセージ配列を返す。
 */
export async function validateCustomCoverFile(
  file: File,
  readDimensions: (target: File) => Promise<CoverImageDimensions | null> = readCoverImageDimensions,
): Promise<string[]> {
  const headerBuffer = await file.slice(0, 12).arrayBuffer();
  const magicFormat = detectCoverFormatFromMagicBytes(new Uint8Array(headerBuffer));
  const extensionFormat = resolveCoverFormatFromExtension(file.name);
  const mimeFormat = resolveCoverFormatFromMime(file.type);

  const shouldInspectDimensions = magicFormat !== null;
  const dimensions = shouldInspectDimensions ? await readDimensions(file) : null;

  return validateCoverAttributes({
    extensionFormat,
    mimeFormat,
    magicFormat,
    sizeBytes: file.size,
    dimensions,
  });
}

/**
 * 検証済み表紙画像をブラウザ `<canvas>` で `1600×2560` の白背景合成 JPEG Data URL へ正規化する。
 */
export async function normalizeCoverImageToJpegDataUrl(file: File): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = CUSTOM_COVER_TARGET_WIDTH;
  canvas.height = CUSTOM_COVER_TARGET_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("画像の変換コンテキストを初期化できませんでした。");
  }

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, CUSTOM_COVER_TARGET_WIDTH, CUSTOM_COVER_TARGET_HEIGHT);

  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      context.drawImage(bitmap, 0, 0, CUSTOM_COVER_TARGET_WIDTH, CUSTOM_COVER_TARGET_HEIGHT);
    } finally {
      bitmap.close();
    }
  } else {
    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("画像の読み込みに失敗しました。"));
        img.src = objectUrl;
      });
      context.drawImage(image, 0, 0, CUSTOM_COVER_TARGET_WIDTH, CUSTOM_COVER_TARGET_HEIGHT);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  return canvas.toDataURL("image/jpeg", CUSTOM_COVER_JPEG_QUALITY);
}
