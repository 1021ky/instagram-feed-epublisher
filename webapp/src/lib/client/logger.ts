/**
 * @file ブラウザ（Client Component / フック）向けの軽量構造化ロガー。
 * Node.js 固有モジュールや Winston に依存せず、`getPublicEnv` で検証された `NEXT_PUBLIC_LOG_LEVEL`
 * （本番既定: `warn`、開発既定: `debug`、テスト既定: `silent`）に従ってブラウザコンソール出力を制御する。
 */
import { type ClientLogLevel, getPublicEnv } from "@/lib/env";

/**
 * ブラウザコンソールへ実際に書き出す対象となる出力メソッド種別。
 */
export type ClientLogMethod = Exclude<ClientLogLevel, "silent">;

/**
 * クライアントログ出力に付帯できる構造化メタデータ。
 */
export type ClientLogMetadata = Record<string, unknown>;

/**
 * クライアントロガーの出力先コンソールインターフェース。
 */
export interface ClientConsoleSink {
  /** デバッグログを出力する */
  debug: (...args: unknown[]) => void;
  /** 情報ログを出力する */
  info: (...args: unknown[]) => void;
  /** 警告ログを出力する */
  warn: (...args: unknown[]) => void;
  /** エラーログを出力する */
  error: (...args: unknown[]) => void;
}

/**
 * クライアントロガー生成時のオプション設定。
 */
export interface ClientLoggerOptions {
  /** 最小出力レベルの明示指定（未指定時は `getPublicEnv().logLevel` を参照） */
  level?: ClientLogLevel;
  /** 出力先コンソール実装（未指定時はグローバル `console` を使用） */
  sink?: Partial<ClientConsoleSink>;
}

/**
 * カテゴリ付きクライアントロガーの公開インターフェース。
 */
export interface ClientLogger {
  /** デバッグレベルのログを出力する */
  debug: (message: string, meta?: ClientLogMetadata) => void;
  /** 情報レベルのログを出力する */
  info: (message: string, meta?: ClientLogMetadata) => void;
  /** 警告レベルのログを出力する */
  warn: (message: string, meta?: ClientLogMetadata) => void;
  /** エラーレベルのログを出力する */
  error: (message: string, meta?: ClientLogMetadata) => void;
}

/** クライアントログレベルごとの重要度スコア（値が大きいほど高重要度） */
const CLIENT_LOG_LEVEL_PRIORITY: Record<ClientLogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 50,
};

/**
 * カテゴリ引数をドット区切りの単一文字列へ正規化する。
 */
function normalizeCategory(category: string | readonly string[]): string {
  if (typeof category === "string") {
    return category.trim();
  }
  return category
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0)
    .join(".");
}

/**
 * 指定ログレベルが現在の最小出力レベル以上であり、出力対象かどうかを判定する。
 */
export function shouldEmitClientLog(
  level: ClientLogMethod,
  configuredLevel: ClientLogLevel,
): boolean {
  return CLIENT_LOG_LEVEL_PRIORITY[level] >= CLIENT_LOG_LEVEL_PRIORITY[configuredLevel];
}

/**
 * ログ出力に付与するカテゴリ接頭辞付きメッセージを組み立てる。
 */
function formatClientLogMessage(category: string, message: string): string {
  return category.length > 0 ? `[${category}] ${message}` : message;
}

/**
 * 指定カテゴリのクライアント向けロガーインスタンスを生成する。
 *
 * @param category - ロガーカテゴリ（例: `"features.feed-filter"` / `["features", "auth"]`）
 * @param options - 最小出力レベルや出力先シンクの上書きオプション
 * @returns ブラウザ安全なクライアントロガーインスタンス
 */
export function getClientLogger(
  category: string | readonly string[],
  options: ClientLoggerOptions = {},
): ClientLogger {
  const normalizedCategory = normalizeCategory(category);

  /**
   * 現在のログレベル設定を解決し、条件を満たす場合のみ出力先シンクへ書き出す。
   */
  function emit(method: ClientLogMethod, message: string, meta?: ClientLogMetadata): void {
    const configuredLevel = options.level ?? getPublicEnv().logLevel;
    if (!shouldEmitClientLog(method, configuredLevel)) {
      return;
    }

    const sink =
      options.sink ?? (typeof globalThis.console !== "undefined" ? globalThis.console : undefined);
    const logFn = sink?.[method];
    if (typeof logFn !== "function") {
      return;
    }

    const formattedMessage = formatClientLogMessage(normalizedCategory, message);
    if (meta !== undefined) {
      logFn.call(sink, formattedMessage, meta);
    } else {
      logFn.call(sink, formattedMessage);
    }
  }

  return {
    debug: (message, meta) => emit("debug", message, meta),
    info: (message, meta) => emit("info", message, meta),
    warn: (message, meta) => emit("warn", message, meta),
    error: (message, meta) => emit("error", message, meta),
  };
}
