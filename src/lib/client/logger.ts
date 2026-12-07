/**
 * @file `@logtape/logtape` を用いたブラウザ（Client Component / フック）向け構造化ロガー。
 * Node.js 固有モジュールや Winston に依存せず、`getPublicEnv` で検証された `NEXT_PUBLIC_LOG_LEVEL`
 * （本番既定: `warn`、開発既定: `debug`、テスト既定: `silent`）に従って LogTape のコンソールシンクを制御する。
 */
import {
  configureSync,
  defaultConsoleFormatter,
  getConsoleSink,
  getLogger as getLogTapeLogger,
  type Logger,
  type LoggerConfig,
  type LogLevel,
  type LogRecord,
} from "@logtape/logtape";
import { type ClientLogLevel, getPublicEnv } from "@/lib/env";

/** クライアントロガー初期化時の差し替えオプション（主にテスト時の出力先差し替えに使用）。 */
export interface ClientLoggerOptions {
  /** 出力先コンソール実装（未指定時はグローバル `console` を使用） */
  console?: Partial<Console>;
}

/** `NEXT_PUBLIC_LOG_LEVEL` のクライアントレベルから LogTape の `LogLevel` への対応表 */
const CLIENT_LOG_LEVEL_MAP: Record<ClientLogLevel, LogLevel | null> = {
  debug: "debug",
  info: "info",
  warn: "warning",
  error: "error",
  silent: null,
};

/** カテゴリ引数を LogTape 用の空要素なし文字列配列へ正規化する。 */
function normalizeCategory(category: string | readonly string[]): string[] {
  const segments = typeof category === "string" ? [category] : category;
  return segments.map((segment) => segment.trim()).filter((segment) => segment.length > 0);
}

/** LogTape 標準のブラウザコンソール整形結果へ、構造化プロパティがあれば末尾に付与する。 */
function formatClientConsoleRecord(record: LogRecord): readonly unknown[] {
  const formatted = defaultConsoleFormatter(record);
  return Object.keys(record.properties).length > 0 ? [...formatted, record.properties] : formatted;
}

/**
 * ブラウザ側 LogTape コンソールロガーを指定環境設定で構成（または再構成）する。
 *
 * @param envSource - 参照する公開環境変数マップ（省略時は `getPublicEnv()` の既定値を使用）
 * @param options - 出力先コンソールの差し替えオプション
 */
export function configureClientLogger(
  envSource?: Record<string, string | undefined>,
  options: ClientLoggerOptions = {},
): void {
  const lowestLevel = CLIENT_LOG_LEVEL_MAP[getPublicEnv(envSource).logLevel];
  const targetConsole = options.console ?? globalThis.console;
  const isSilent = lowestLevel === null || targetConsole === undefined;

  const loggers: LoggerConfig<string, string>[] = isSilent
    ? [
        { category: [], lowestLevel: null, sinks: [] },
        { category: ["logtape", "meta"], lowestLevel: null, sinks: [], parentSinks: "override" },
      ]
    : [
        { category: [], lowestLevel, sinks: ["console"] },
        {
          category: ["logtape", "meta"],
          lowestLevel: "warning",
          sinks: ["console"],
          parentSinks: "override",
        },
      ];

  configureSync({
    reset: true,
    sinks: isSilent
      ? {}
      : {
          console: getConsoleSink({
            console: targetConsole as Console,
            formatter: formatClientConsoleRecord,
          }),
        },
    loggers,
  });
}

// ブラウザ実行時のみ自動初期化する（SSR / Node 実行時にサーバー側の Winston シンク構成を上書きしないため）
if (typeof window !== "undefined") {
  configureClientLogger();
}

/**
 * 指定カテゴリのクライアント向け LogTape ロガーインスタンスを取得する。
 *
 * @param category - ロガーカテゴリ（例: `"features.feed-filter"` / `["features", "auth"]`）
 * @returns ブラウザ安全な LogTape ロガーインスタンス
 */
export function getClientLogger(category: string | readonly string[]): Logger {
  return getLogTapeLogger(normalizeCategory(category));
}
