/**
 * @file linebreak（Unicode UAX #14 準拠の行分割位置算出ライブラリ）のモジュール型宣言。
 */

declare module "linebreak" {
  /**
   * 文字列内の 1 つの改行可能位置。
   */
  export interface LineBreak {
    /** 元の文字列に対する UTF-16 オフセット位置 */
    position: number;
    /** 強制改行（`\n` 等）かどうか */
    required: boolean;
  }

  /**
   * Unicode Line Breaking Algorithm (UAX #14) に基づき改行候補を順次返すイテレータ。
   */
  export default class LineBreaker {
    constructor(text: string);
    /** 次の改行候補を返す（末尾到達時は `null`） */
    nextBreak(): LineBreak | null;
  }
}
