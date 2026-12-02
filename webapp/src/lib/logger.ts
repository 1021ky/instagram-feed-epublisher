/**
 * @file LogTape と Winston を組み合わせたサーバーサイド構造化ロガー基盤。
 * 本番環境 (`NODE_ENV=production`) では Cloud Run / Cloud Logging 互換の ANSI なし 1 行 JSON を stdout へ出力し、
 * 開発環境では人間可読なコンソール出力と日次ログファイル出力を行う。
 * `NODE_ENV=test` または `LOG_LEVEL=silent` の場合は stdout・ファイル出力を完全に抑止する。
 */
import path from "node:path";
import type { Writable } from "node:stream";
import { inspect } from "node:util";
import { getWinstonSink } from "@logtape/adaptor-winston";
import {
  configureSync,
  getLogger as getLogTapeLogger,
  type LoggerConfig,
  type LogLevel,
  type LogRecord,
  type Sink,
} from "@logtape/logtape";
import winston from "winston";
import { type EnvLogLevel, getLoggerEnv } from "@/lib/env";

/**
 * Google Cloud Logging が認識する構造化ログの重要度 (`severity`) 種別。
 */
export type CloudLoggingSeverity = "DEBUG" | "INFO" | "WARNING" | "ERROR" | "CRITICAL";

/**
 * サーバーロガー初期化時の差し替えオプション（主にテスト時の出力先分離に使用）。
 */
export interface ServerLoggerOptions {
  /** stdout の代わりにログを書き込む出力ストリーム（未指定時は `winston.transports.Console` を使用） */
  stdout?: Writable;
  /** 開発環境向け日次ログファイルの出力ディレクトリ（未指定時は `process.cwd()/logs`） */
  logDir?: string;
}

/**
 * 初期化済みサーバーロガーの終了ハンドル。
 */
export interface ConfiguredServerLogger {
  /** 内部の Winston トランスポート（ファイルストリーム等）をフラッシュして閉じる */
  close: () => Promise<void>;
}

/** LogTape レベルから Google Cloud Logging の `severity` への対応表 */
const CLOUD_LOGGING_SEVERITY_MAP: Record<LogLevel, CloudLoggingSeverity> = {
  trace: "DEBUG",
  debug: "DEBUG",
  info: "INFO",
  warning: "WARNING",
  error: "ERROR",
  fatal: "CRITICAL",
};

/** サーバーログ環境変数レベルから Winston の npm レベルへの対応表 */
const WINSTON_LEVEL_MAP: Record<EnvLogLevel, string> = {
  trace: "silly",
  debug: "debug",
  info: "info",
  warning: "warn",
  error: "error",
  fatal: "error",
  silent: "error",
};

/** 再構成時に前回インスタンスのファイルハンドルを解放するための保持参照 */
let activeWinstonLogger: winston.Logger | null = null;

/**
 * LogTape のログレベルを Google Cloud Logging 互換の `severity` 文字列へ変換する。
 */
export function toCloudLoggingSeverity(level: LogLevel): CloudLoggingSeverity {
  return CLOUD_LOGGING_SEVERITY_MAP[level];
}

/**
 * Winston のレベル文字列からフォールバック用の Cloud Logging `severity` を導出する。
 */
function mapWinstonLevelToCloudSeverity(level: string): CloudLoggingSeverity {
  switch (level) {
    case "silly":
    case "debug":
    case "verbose":
      return "DEBUG";
    case "warn":
      return "WARNING";
    case "error":
      return "ERROR";
    default:
      return "INFO";
  }
}

/**
 * 構造化メタデータ内の値を JSON シリアライズ可能な形式へ安全に正規化する。
 * `Error` インスタンスの非列挙プロパティ展開、`bigint` の文字列化、循環参照の回避を行う。
 */
function normalizeLogValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      ...(value.stack ? { stack: value.stack } : {}),
    };
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (seen.has(value)) {
    return "[Circular]";
  }

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => normalizeLogValue(item, seen));
    }
    const normalized: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value)) {
      if (entryValue !== undefined) {
        normalized[key] = normalizeLogValue(entryValue, seen);
      }
    }
    return normalized;
  } finally {
    seen.delete(value);
  }
}

/**
 * Winston の TransformableInfo を Cloud Logging 互換の 1 行 JSON 文字列へ整形する。
 */
function formatCloudLoggingJson(info: winston.Logform.TransformableInfo): string {
  const { level, message, timestamp, category, severity, ...rest } = info;
  const resolvedSeverity =
    typeof severity === "string"
      ? severity
      : mapWinstonLevelToCloudSeverity(String(level ?? "info"));
  const resolvedTimestamp =
    typeof timestamp === "string" && timestamp.length > 0 ? timestamp : new Date().toISOString();
  const resolvedMessage = typeof message === "string" ? message : String(message ?? "");

  const payload: Record<string, unknown> = {
    severity: resolvedSeverity,
    timestamp: resolvedTimestamp,
    ...(typeof category === "string" && category.length > 0 ? { category } : {}),
    message: resolvedMessage,
  };

  for (const [key, value] of Object.entries(rest)) {
    if (value !== undefined) {
      payload[key] = normalizeLogValue(value);
    }
  }

  return JSON.stringify(payload);
}

/**
 * LogTape のメッセージ補間値を ANSI カラーコードなしの文字列へ変換する。
 */
function formatPlainInterpolatedValue(value: unknown): string {
  return typeof value === "string" ? value : inspect(value, { colors: false });
}

/**
 * Winston ロガーへ LogTape レコードを転送するシンクを生成する。
 * 本番環境では `category`・`severity`・`timestamp` を構造化フィールドとして付与し、
 * メッセージ本文への `[category]` 文字列埋め込みを行わない。
 */
function createLogTapeWinstonSink(
  winstonLogger: winston.Logger,
  options: { isProduction: boolean },
): Sink {
  const baseSink = getWinstonSink(winstonLogger, {
    category: options.isProduction
      ? false
      : {
          separator: ".",
          position: "start",
          decorator: "[]",
        },
    valueFormatter: formatPlainInterpolatedValue,
  });

  return (record: LogRecord) => {
    if (!options.isProduction) {
      baseSink(record);
      return;
    }

    const enrichedRecord: LogRecord = {
      ...record,
      properties: {
        ...record.properties,
        category: record.category.join("."),
        severity: toCloudLoggingSeverity(record.level),
        timestamp: new Date(record.timestamp).toISOString(),
      },
    };
    baseSink(enrichedRecord);
  };
}

/**
 * 指定された環境変数および出力先オプションを用いて Winston トランスポート群を構築する。
 */
function createWinstonTransports(
  env: ReturnType<typeof getLoggerEnv>,
  options: ServerLoggerOptions,
): winston.transport[] {
  if (env.isSilent) {
    return [];
  }

  const transports: winston.transport[] = [];
  const consoleFormat = env.isProduction
    ? winston.format.combine(
        winston.format.timestamp(),
        winston.format.printf((info) => formatCloudLoggingJson(info)),
      )
    : winston.format.combine(
        winston.format.timestamp(),
        winston.format.colorize(),
        winston.format.printf(({ timestamp, level, message }) => {
          return `${timestamp} ${level}: ${message}`;
        }),
      );

  if (options.stdout) {
    transports.push(
      new winston.transports.Stream({
        stream: options.stdout,
        format: consoleFormat,
      }),
    );
  } else {
    transports.push(
      new winston.transports.Console({
        format: consoleFormat,
      }),
    );
  }

  if (env.isDevelopment) {
    const today = new Date().toISOString().split("T")[0];
    const logDir = options.logDir ?? path.join(process.cwd(), "logs");
    const logFilePath = path.join(logDir, `${today}.log`);

    transports.push(
      new winston.transports.File({
        filename: logFilePath,
        format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
      }),
    );
  }

  return transports;
}

/**
 * Winston ロガーの全トランスポートを確実にフラッシュ・終了させる。
 */
function closeWinstonLogger(winstonLogger: winston.Logger): Promise<void> {
  return new Promise((resolve) => {
    if (winstonLogger.transports.length === 0) {
      winstonLogger.close();
      resolve();
      return;
    }
    winstonLogger.once("finish", () => resolve());
    winstonLogger.end();
  });
}

/**
 * サーバー側 LogTape + Winston ロガーを指定環境設定で構成（または再構成）する。
 *
 * @param envSource - 参照する環境変数マップ（省略時は `process.env`）
 * @param options - 出力先ストリームやログディレクトリの差し替えオプション
 * @returns トランスポートを安全に閉じるためのハンドル
 */
export function configureServerLogger(
  envSource: Record<string, string | undefined> = process.env,
  options: ServerLoggerOptions = {},
): ConfiguredServerLogger {
  if (activeWinstonLogger) {
    activeWinstonLogger.close();
    activeWinstonLogger = null;
  }

  const env = getLoggerEnv(envSource);
  const transports = createWinstonTransports(env, options);
  const winstonLogger = winston.createLogger({
    level: WINSTON_LEVEL_MAP[env.logLevel],
    silent: env.isSilent,
    transports,
  });
  activeWinstonLogger = winstonLogger;

  const loggers: LoggerConfig<string, string>[] = env.isSilent
    ? [
        {
          category: [],
          lowestLevel: null,
          sinks: [],
        },
        {
          category: ["logtape", "meta"],
          lowestLevel: null,
          sinks: [],
        },
      ]
    : [
        {
          category: [],
          lowestLevel: env.logLevel as LogLevel,
          sinks: ["winston"],
        },
        {
          category: ["logtape", "meta"],
          lowestLevel: "warning",
          sinks: ["winston"],
        },
      ];

  configureSync({
    reset: true,
    sinks: {
      winston: createLogTapeWinstonSink(winstonLogger, { isProduction: env.isProduction }),
    },
    loggers,
  });

  return {
    close: async () => {
      if (activeWinstonLogger === winstonLogger) {
        activeWinstonLogger = null;
      }
      await closeWinstonLogger(winstonLogger);
    },
  };
}

// モジュール初回読み込み時に現在の環境変数でサーバーロガーを初期化する
configureServerLogger();

/**
 * 指定カテゴリのサーバー用ロガーインスタンスを取得する。
 *
 * @param category - ロガーカテゴリ（例: `"instagram.graph-client"` / `["api", "epub"]`）
 * @returns LogTape ロガーインスタンス
 */
export function getLogger(category: string | string[]) {
  const categoryArray = typeof category === "string" ? [category] : category;
  return getLogTapeLogger(categoryArray);
}
