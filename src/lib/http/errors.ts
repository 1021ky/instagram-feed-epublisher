/**
 * @file BFF API 境界で利用する共通エラークラス定義。
 */

/**
 * リクエスト入力・クエリパラメータのバリデーション違反（HTTP 400）を表す境界エラー。
 */
export class ApiValidationError extends Error {
  /**
   * 入力検証エラーのメッセージを指定してインスタンスを生成する。
   */
  constructor(message: string) {
    super(message);
    this.name = "ApiValidationError";
  }
}

/**
 * 未ログインやアクセストークン欠落などの認証エラー（HTTP 401）を表す境界エラー。
 */
export class ApiUnauthorizedError extends Error {
  /**
   * 認証エラーのメッセージを指定してインスタンスを生成する。
   */
  constructor(message: string) {
    super(message);
    this.name = "ApiUnauthorizedError";
  }
}
