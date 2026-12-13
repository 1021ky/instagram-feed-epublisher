/**
 * @file EPUB 収録テキストから使用文字を抽出し、埋め込み用の軽量 TTF サブセットフォントを生成するモジュール。
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import subsetFont from "subset-font";
import { getLogger } from "@/lib/logger";
import { loadFonts, resolveFontPath } from "./cover-renderer";

const logger = getLogger("epub.font-subsetter");

/** EPUB 内に埋め込む標準フォントファイル名（`@font-face` の参照先と一致させる） */
export const EMBEDDED_REGULAR_FONT_FILENAME = "NotoSansJP-Regular.ttf";

/** EPUB 内に埋め込む太字フォントファイル名（`@font-face` の参照先と一致させる） */
export const EMBEDDED_BOLD_FONT_FILENAME = "NotoSansJP-Bold.ttf";

/** 欠字防止のため常時サブセットへ含める ASCII 印字文字および日本語基本記号・定型 UI 語句 */
const BASELINE_SAFE_CHARACTERS = [
  " !\"#$%&'()*+,-./0123456789:;<=>?@",
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`",
  "abcdefghijklmnopqrstuvwxyz{|}~",
  "　、。・…―ー〜！？：；（）「」『』【】［］〈〉《》",
  "目次表紙本文写真Instagramで元の投稿を見る",
].join("");

/**
 * サブセット生成関数の型（テスト時のフォールバック検証用に DI 可能）。
 */
export type SubsetFontFn = (
  buffer: Buffer,
  text: string,
  options: { targetFormat: "truetype" },
) => Promise<Buffer>;

/**
 * サブセット生成時の追加オプション。
 */
export interface CreateSubsetFontsOptions {
  /** サブセット生成関数（既定は `subset-font`） */
  subsetter?: SubsetFontFn;
}

/**
 * 埋め込みフォント準備結果。
 */
export interface SubsetFontResult {
  /** EPUB へ同梱する TTF ファイルの絶対パス配列（Regular, Bold） */
  fontPaths: [string, string];
  /** サブセット化が適用されたか（失敗時フォールバックでは false） */
  isSubsetted: boolean;
}

/**
 * 収録テキストと安全基本文字集合から重複のないサブセット対象文字列を構築します。
 *
 * @param collectedText EPUB 収録テキストを連結した文字列
 * @returns 重複排除済みのサブセット対象文字列
 */
export function buildSubsetCharacterSet(collectedText: string): string {
  const uniqueChars = new Set<string>();
  for (const char of BASELINE_SAFE_CHARACTERS) {
    uniqueChars.add(char);
  }
  for (const char of collectedText) {
    if (char !== "\r" && char !== "\n") {
      uniqueChars.add(char);
    }
  }
  return Array.from(uniqueChars).join("");
}

/**
 * KDP・Apple Books・Google Play Books の 3 ストア共通で埋め込み可能な軽量 TTF サブセットを生成します。
 *
 * Why not:
 * - WOFF2 は KDP の変換エンジンで無視・破棄されるため、全ストア互換の `truetype`（TTF）出力とする。
 * - サブセット化失敗時に書籍生成全体を落とす案は採らず、元 TTF へフォールバックして可用性を維持する。
 *
 * @param collectedText EPUB 内で描画されるタイトル・キャプション・目次等のテキスト
 * @param outputDir 一時ビルドディレクトリ
 * @param options テスト・差し替え用オプション
 * @returns 生成済み（またはフォールバック先）の TTF ファイルパス配列
 */
export async function createSubsetFonts(
  collectedText: string,
  outputDir: string,
  options?: CreateSubsetFontsOptions,
): Promise<SubsetFontResult> {
  const subsetText = buildSubsetCharacterSet(collectedText);
  const runSubsetter: SubsetFontFn = options?.subsetter ?? subsetFont;
  const startTime = Date.now();

  try {
    const loadedFonts = await loadFonts();
    const regularSource = Buffer.from(loadedFonts.regular);
    const boldSource = Buffer.from(loadedFonts.bold);

    const [subsetRegular, subsetBold] = await Promise.all([
      runSubsetter(regularSource, subsetText, { targetFormat: "truetype" }),
      runSubsetter(boldSource, subsetText, { targetFormat: "truetype" }),
    ]);

    const fontsDir = path.join(outputDir, "fonts");
    await mkdir(fontsDir, { recursive: true });
    const regularPath = path.join(fontsDir, EMBEDDED_REGULAR_FONT_FILENAME);
    const boldPath = path.join(fontsDir, EMBEDDED_BOLD_FONT_FILENAME);

    await Promise.all([writeFile(regularPath, subsetRegular), writeFile(boldPath, subsetBold)]);

    logger.info("EPUB 埋め込み用 TTF フォントのサブセット化を完了しました", {
      uniqueCharacterCount: Array.from(subsetText).length,
      originalBytes: regularSource.byteLength + boldSource.byteLength,
      subsetBytes: subsetRegular.byteLength + subsetBold.byteLength,
      durationMs: Date.now() - startTime,
    });

    return {
      fontPaths: [regularPath, boldPath],
      isSubsetted: true,
    };
  } catch (error) {
    logger.warn("フォントのサブセット化に失敗したため元 TTF フォントへフォールバックします", {
      uniqueCharacterCount: Array.from(subsetText).length,
      error: error instanceof Error ? error.message : String(error),
    });

    return {
      fontPaths: [
        resolveFontPath(EMBEDDED_REGULAR_FONT_FILENAME),
        resolveFontPath(EMBEDDED_BOLD_FONT_FILENAME),
      ],
      isSubsetted: false,
    };
  }
}
