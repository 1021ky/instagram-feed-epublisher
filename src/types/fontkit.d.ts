/**
 * @file fontkit（TTF / OTF / WOFF / WOFF2 対応フォントメトリクスエンジン）のモジュール型宣言。
 */

declare module "fontkit" {
  /**
   * 1 グリフのメトリクス情報。
   */
  export interface FontkitGlyph {
    /** フォント内のグリフ ID（未収録文字は 0: `.notdef`） */
    id: number;
    /** フォント単位（`unitsPerEm` 基準）の前進幅 */
    advanceWidth: number;
  }

  /**
   * テキストシェーピング結果のグリフ列。
   */
  export interface FontkitGlyphRun {
    /** レイアウト後のグリフ配列 */
    glyphs: FontkitGlyph[];
    /** フォント単位（`unitsPerEm` 基準）の合計前進幅 */
    advanceWidth: number;
  }

  /**
   * 読み込み済み単一フォントオブジェクト。
   */
  export interface FontkitFont {
    /** フォントが持つ Unicode コードポイント一覧 */
    characterSet: number[];
    /** 1 em あたりのフォント設計単位数 */
    unitsPerEm: number;
    /** ベースラインから上端までの距離（フォント単位） */
    ascent: number;
    /** ベースラインから下端までの距離（フォント単位） */
    descent: number;
    /** 行間ギャップ（フォント単位） */
    lineGap: number;
    /** 指定 Unicode コードポイントのグリフをフォントが保持しているか判定する */
    hasGlyphForCodePoint(codePoint: number): boolean;
    /** 指定 Unicode コードポイントに対応するグリフ情報を返す */
    glyphForCodePoint(codePoint: number): FontkitGlyph;
    /** 文字列をレイアウトしてグリフ列と合計前進幅を算出する */
    layout(text: string): FontkitGlyphRun;
  }

  /**
   * 複数フォントを含むフォントコレクション（TTC / OTC 等）。
   */
  export interface FontkitFontCollection {
    /** コレクションに含まれるフォント配列 */
    fonts: FontkitFont[];
  }

  /**
   * バイナリバッファ（TTF / OTF / WOFF / WOFF2 等）からフォントを生成する。
   */
  export function create(
    buffer: Uint8Array,
    postscriptName?: string,
  ): FontkitFont | FontkitFontCollection;
}
