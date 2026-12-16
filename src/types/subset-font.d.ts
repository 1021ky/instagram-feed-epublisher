/**
 * @file subset-font（HarfBuzz WASM フォントサブセット生成ライブラリ）のモジュール型宣言。
 */

declare module "subset-font" {
  /**
   * フォントサブセット生成オプション。
   */
  export interface SubsetFontOptions {
    /** 出力フォント形式（互換性のため `truetype` を使用） */
    targetFormat?: "sfnt" | "truetype" | "woff" | "woff2";
    /** 文字を絞らず全グリフを含む出力を生成する */
    keepAllGlyphs?: boolean;
    /** フォント変換オプション */
    preserveNameIds?: number[];
  }

  /**
   * 指定されたフォントバッファから対象文字のみを含むサブセットフォントを生成します。
   */
  export default function subsetFont(
    buffer: Buffer,
    text: string,
    options?: SubsetFontOptions,
  ): Promise<Buffer>;
}
