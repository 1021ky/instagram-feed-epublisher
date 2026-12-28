/**
 * @file LogTape と Winston を組み合わせたサーバーサイド構造化ロガー基盤。
 * 本番環境 (`NODE_ENV=production`) では Cloud Run / Cloud Logging 互換の ANSI なし 1 行 JSON を stdout へ出力し、
 * 開発環境では人間可読なコンソール出力と日次ログファイル出力を行う。
 * `NODE_ENV=test` または `LOG_LEVEL=silent` の場合は stdout・ファイル出力を完全に抑止する。
 */
import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Writable } from "node:stream";
import { inspect } from "node:util";
import {
  configureSync,
  getLogger as getLogTapeLogger,
  type LoggerConfig,
  type LogLevel,
  type LogRecord,
  sanitizeControlSequences,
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

/**
 * LogTape レコード由来の権威ある構造化エンベロープ情報。
 * 呼び出し元メタデータによる予約フィールド上書きを防ぐため内部 Symbol 経由で受け渡す。
 */
interface CloudLoggingEnvelope {
  /** Cloud Logging の重要度 (`severity`) */
  severity: CloudLoggingSeverity;
  /** ISO-8601 形式のタイムスタンプ */
  timestamp: string;
  /** ドット区切りのロガーカテゴリ */
  category: string;
  /** ANSI コードを含まないプレーン本文 */
  message: string;
  /** 呼び出し元から渡された構造化プロパティ */
  properties: Record<string, unknown>;
}

/** Cloud Logging の予約トップレベルフィールドと衝突させないための内部 Symbol キー */
const CLOUD_ENVELOPE_KEY = Symbol("cloudLoggingEnvelope");

/** 呼び出し元メタデータで上書きさせてはならない Cloud Logging 予約フィールド名 */
const RESERVED_CLOUD_FIELDS = new Set(["severity", "timestamp", "category", "message", "level"]);

/** 開発環境ファイル出力で上書きさせてはならない基本フィールド名 */
const RESERVED_DEV_FIELDS = new Set(["level", "message", "timestamp"]);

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
 * 循環参照を回避しつつ、`Error`（`cause`・独自列挙プロパティ含む）・`Date`・`URL`・`RegExp`・`Set`・`Map`・`bigint` を展開する。
 */
function normalizeLogValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (value instanceof URL) {
    return value.href;
  }
  if (value instanceof RegExp) {
    return value.toString();
  }
  if (seen.has(value)) {
    return "[Circular]";
  }

  seen.add(value);
  try {
    if (value instanceof Error) {
      const normalizedError: Record<string, unknown> = {
        name: value.name,
        message: value.message,
      };
      if (value.stack) {
        normalizedError.stack = value.stack;
      }
      if (value.cause !== undefined) {
        normalizedError.cause = normalizeLogValue(value.cause, seen);
      }
      for (const [key, entryValue] of Object.entries(value)) {
        if (entryValue !== undefined && !(key in normalizedError)) {
          normalizedError[key] = normalizeLogValue(entryValue, seen);
        }
      }
      return normalizedError;
    }

    if (Array.isArray(value)) {
      return value.map((item) => normalizeLogValue(item, seen));
    }

    if (value instanceof Set) {
      return Array.from(value, (item) => normalizeLogValue(item, seen));
    }

    if (value instanceof Map) {
      return Object.fromEntries(
        value
          .entries()
          .map(([entryKey, entryValue]) => [String(entryKey), normalizeLogValue(entryValue, seen)]),
      );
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
 * 呼び出し元メタデータをトップレベル項目と予約キー衝突分へ分離して格納する。
 * 予約キーと衝突した項目は欠落させず `meta`（既に `meta` が存在する場合は `reservedMeta`）へ退避する。
 */
function appendSafeMetadata(
  target: Record<string, unknown>,
  properties: Record<string, unknown>,
  reservedKeys: ReadonlySet<string>,
): void {
  const collidingFields: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(properties)) {
    if (value === undefined) {
      continue;
    }
    const normalized = normalizeLogValue(value);
    if (reservedKeys.has(key)) {
      collidingFields[key] = normalized;
    } else {
      target[key] = normalized;
    }
  }

  if (Object.keys(collidingFields).length > 0) {
    const bucketKey = "meta" in target ? "reservedMeta" : "meta";
    target[bucketKey] = collidingFields;
  }
}

/**
 * JSON 文字列内の DEL (`U+007F`) および C1 制御文字 (`U+0080`–`U+009F`) を `\uXXXX` へエスケープする。
 * `JSON.stringify()` がそのまま出力する 8 ビット CSI (`U+009B`) / OSC (`U+009D`) 等を無害化しつつ、
 * `JSON.parse()` での往復同一性を維持する（LogTape 2.3.7 の `getJsonLinesFormatter()` 相当）。
 */
function escapeJsonControlChars(json: string): string {
  let result: string | null = null;
  for (let i = 0; i < json.length; i++) {
    const code = json.charCodeAt(i);
    if (code >= 0x7f && code <= 0x9f) {
      if (result === null) {
        result = json.slice(0, i);
      }
      result += `\\u${code.toString(16).padStart(4, "0")}`;
    } else if (result !== null) {
      result += json[i];
    }
  }
  return result ?? json;
}

/**
 * Winston の TransformableInfo を Cloud Logging 互換の 1 行 JSON 文字列へ整形する。
 */
function formatCloudLoggingJson(info: winston.Logform.TransformableInfo): string {
  const envelope = info[CLOUD_ENVELOPE_KEY] as CloudLoggingEnvelope | undefined;

  if (envelope) {
    const payload: Record<string, unknown> = {
      severity: envelope.severity,
      timestamp: envelope.timestamp,
      ...(envelope.category.length > 0 ? { category: envelope.category } : {}),
      message: envelope.message,
    };
    appendSafeMetadata(payload, envelope.properties, RESERVED_CLOUD_FIELDS);
    return escapeJsonControlChars(JSON.stringify(payload));
  }

  const { level, message, timestamp, category, severity, ...rest } = info;
  const payload: Record<string, unknown> = {
    severity:
      typeof severity === "string"
        ? severity
        : mapWinstonLevelToCloudSeverity(String(level ?? "info")),
    timestamp:
      typeof timestamp === "string" && timestamp.length > 0 ? timestamp : new Date().toISOString(),
    ...(typeof category === "string" && category.length > 0 ? { category } : {}),
    message:
      typeof message === "string"
        ? message
        : message == null
          ? ""
          : formatPlainInterpolatedValue(message),
  };
  appendSafeMetadata(payload, rest, RESERVED_CLOUD_FIELDS);
  return escapeJsonControlChars(JSON.stringify(payload));
}

/**
 * LogTape のメッセージ補間値を ANSI カラーコードなしの文字列へ変換する。
 */
function formatPlainInterpolatedValue(value: unknown): string {
  return typeof value === "string" ? value : inspect(value, { colors: false });
}

/**
 * LogTape のメッセージセグメント配列からプレーンテキスト本文を組み立てる。
 */
function formatLogTapeMessage(record: LogRecord): string {
  let message = "";
  for (let i = 0; i < record.message.length; i += 2) {
    const chunk = record.message[i];
    message +=
      typeof chunk === "string" ? chunk : chunk == null ? "" : formatPlainInterpolatedValue(chunk);
    if (i + 1 < record.message.length) {
      message += formatPlainInterpolatedValue(record.message[i + 1]);
    }
  }
  return message;
}

/**
 * Winston ロガーへ LogTape レコードを転送するシンクを生成する。
 * `@logtape/adaptor-winston` の `getWinstonSink` は Winston の 2 引数形式 (`logger[level](message, properties)`)
 * を呼び出すため、`%s`/`%d`/`%%` やパーセントエンコード URL (`%c3`/`%d0`/`%f0`) を含む本文でメタデータが欠落し、
 * また `properties.message` が本文を書き換える問題がある。
 * これを回避するため 1 引数オブジェクト形式 (`winstonLogger.log(entry)`) を直接呼び出す。
 */
function createLogTapeWinstonSink(
  winstonLogger: winston.Logger,
  options: { isProduction: boolean },
): Sink {
  return (record: LogRecord) => {
    const level = WINSTON_LEVEL_MAP[record.level];
    const plainMessage = formatLogTapeMessage(record);
    const category = record.category.join(".");
    const timestamp = new Date(record.timestamp).toISOString();

    if (options.isProduction) {
      const envelope: CloudLoggingEnvelope = {
        severity: toCloudLoggingSeverity(record.level),
        timestamp,
        category,
        message: plainMessage,
        properties: record.properties,
      };
      winstonLogger.log({
        level,
        message: plainMessage,
        [CLOUD_ENVELOPE_KEY]: envelope,
      });
      return;
    }

    const safeCategory = sanitizeControlSequences(category, { sgr: "escape", newlines: "escape" });
    const safeMessage = sanitizeControlSequences(plainMessage);
    const devMessage = safeCategory.length > 0 ? `[${safeCategory}] ${safeMessage}` : safeMessage;
    const devPayload: Record<string, unknown> = {};
    appendSafeMetadata(devPayload, record.properties, RESERVED_DEV_FIELDS);
    winstonLogger.log({
      ...devPayload,
      level,
      message: devMessage,
      timestamp,
    });
  };
}

/**
 * 指定された環境変数および出力先オプションを用いて Winston トランスポート群を構築する。
 */
function createWinstonTransports(
  env: ReturnType<typeof getLoggerEnv>,
  options: ServerLoggerOptions,
): Array<
  | winston.transports.StreamTransportInstance
  | winston.transports.ConsoleTransportInstance
  | winston.transports.FileTransportInstance
> {
  if (env.isSilent) {
    return [];
  }

  const transports: Array<
    | winston.transports.StreamTransportInstance
    | winston.transports.ConsoleTransportInstance
    | winston.transports.FileTransportInstance
  > = [];
  const consoleFormat = env.isProduction
    ? winston.format.printf((info) => formatCloudLoggingJson(info))
    : winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ timestamp, level, message }) => {
          const tsText = typeof timestamp === "string" ? timestamp : "";
          const msgText =
            typeof message === "string"
              ? message
              : message == null
                ? ""
                : formatPlainInterpolatedValue(message);
          return `${tsText} ${level}: ${msgText}`;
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
    mkdirSync(logDir, { recursive: true });
    const logFilePath = path.join(logDir, `${today}.log`);

    transports.push(
      new winston.transports.File({
        filename: logFilePath,
        format: winston.format.json(),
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
 * @param envSource - 参照する環境変数マップ（省略時は `getLoggerEnv()` の既定値を使用）
 * @param options - 出力先ストリームやログディレクトリの差し替えオプション
 * @returns トランスポートを安全に閉じるためのハンドル
 */
export function configureServerLogger(
  envSource?: Record<string, string | undefined>,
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
    // oxlint-disable-next-line typescript/no-unsafe-class-instance-assignment -- winston の型定義で transports.* が class ではなく interface extends TransportStream として宣言されているため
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
          parentSinks: "override",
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
          parentSinks: "override",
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
