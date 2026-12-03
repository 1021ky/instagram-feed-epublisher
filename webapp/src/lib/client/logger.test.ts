import { configureSync, type LogRecord, resetSync } from "@logtape/logtape";
import { afterEach, describe, expect, it, vi } from "vitest";
import { configureClientLogger, getClientLogger } from "@/lib/client/logger";

/** ブラウザコンソールで検証対象とする出力メソッド種別 */
type ConsoleMethod = "debug" | "info" | "warn" | "error";

/** テスト前後で復元するための元の NODE_ENV */
const originalNodeEnv = process.env.NODE_ENV;
/** テスト前後で復元するための元の NEXT_PUBLIC_LOG_LEVEL */
const originalPublicLogLevel = process.env.NEXT_PUBLIC_LOG_LEVEL;

/**
 * 出力呼び出しを記録するテスト用コンソールオブジェクトを生成する。
 */
function createRecordingConsole() {
  const calls: Array<{ method: ConsoleMethod; args: unknown[] }> = [];
  const recordingConsole: Partial<Console> = {
    debug: (...args: unknown[]) => calls.push({ method: "debug", args }),
    info: (...args: unknown[]) => calls.push({ method: "info", args }),
    warn: (...args: unknown[]) => calls.push({ method: "warn", args }),
    error: (...args: unknown[]) => calls.push({ method: "error", args }),
  };
  return { console: recordingConsole, calls };
}

/**
 * テストケース用に `NODE_ENV` と `NEXT_PUBLIC_LOG_LEVEL` を一時設定する。
 */
function setClientLogEnv(env: { nodeEnv?: string; publicLogLevel?: string }) {
  const mutableEnv = process.env as Record<string, string | undefined>;
  if (env.nodeEnv === undefined) {
    delete mutableEnv.NODE_ENV;
  } else {
    mutableEnv.NODE_ENV = env.nodeEnv;
  }
  if (env.publicLogLevel === undefined) {
    delete mutableEnv.NEXT_PUBLIC_LOG_LEVEL;
  } else {
    mutableEnv.NEXT_PUBLIC_LOG_LEVEL = env.publicLogLevel;
  }
}

describe("クライアント構造化ロガー (client/logger)", () => {
  afterEach(() => {
    resetSync();
    setClientLogEnv({
      nodeEnv: originalNodeEnv,
      publicLogLevel: originalPublicLogLevel,
    });
    vi.restoreAllMocks();
  });

  describe("環境変数による出力レベル制御 (NODE_ENV / NEXT_PUBLIC_LOG_LEVEL)", () => {
    it.each<{
      label: string;
      nodeEnv: string | undefined;
      publicLogLevel: string | undefined;
      expectedMethods: ConsoleMethod[];
    }>([
      {
        label: "本番環境かつ未指定 -> デフォルト warn (warn / error のみ出力)",
        nodeEnv: "production",
        publicLogLevel: undefined,
        expectedMethods: ["warn", "error"],
      },
      {
        label: "本番環境かつ NEXT_PUBLIC_LOG_LEVEL=info -> info 以上を出力",
        nodeEnv: "production",
        publicLogLevel: "info",
        expectedMethods: ["info", "warn", "error"],
      },
      {
        label: "本番環境かつ NEXT_PUBLIC_LOG_LEVEL=silent -> 全出力を抑止",
        nodeEnv: "production",
        publicLogLevel: "silent",
        expectedMethods: [],
      },
      {
        label: "開発環境かつ未指定 -> デフォルト debug (全レベル出力)",
        nodeEnv: "development",
        publicLogLevel: undefined,
        expectedMethods: ["debug", "info", "warn", "error"],
      },
      {
        label: "開発環境かつ NEXT_PUBLIC_LOG_LEVEL=silent -> E2E ノイズを完全抑止",
        nodeEnv: "development",
        publicLogLevel: "silent",
        expectedMethods: [],
      },
      {
        label: "テスト環境かつ未指定 -> デフォルト silent (テストノイズを抑止)",
        nodeEnv: "test",
        publicLogLevel: undefined,
        expectedMethods: [],
      },
      {
        label: "テスト環境かつ NEXT_PUBLIC_LOG_LEVEL=error -> error のみ明示許可",
        nodeEnv: "test",
        publicLogLevel: "error",
        expectedMethods: ["error"],
      },
    ])("$label となること", ({ nodeEnv, publicLogLevel, expectedMethods }) => {
      const recording = createRecordingConsole();
      configureClientLogger(
        { NODE_ENV: nodeEnv, NEXT_PUBLIC_LOG_LEVEL: publicLogLevel },
        { console: recording.console },
      );

      const logger = getClientLogger("features.feed-filter");
      logger.debug("debug message");
      logger.info("info message");
      logger.warn("warn message");
      logger.error("error message");

      expect(recording.calls.map((entry) => entry.method)).toEqual(expectedMethods);
    });
  });

  describe("カテゴリ正規化・LogTape コンソール整形と構造化メタデータ出力", () => {
    it.each<{
      label: string;
      category: string | readonly string[];
      expectedCategory: string[];
      expectedCategoryFragment: string;
    }>([
      {
        label: "単一文字列カテゴリ",
        category: "features.epub-export",
        expectedCategory: ["features.epub-export"],
        expectedCategoryFragment: "%cfeatures.epub-export ",
      },
      {
        label: "配列カテゴリ（LogTape 階層表現）",
        category: ["features", "auth", "flow"],
        expectedCategory: ["features", "auth", "flow"],
        expectedCategoryFragment: "%cfeatures·auth·flow ",
      },
      {
        label: "前後空白・空要素を含む配列カテゴリ",
        category: [" features ", "", "   ", " auth "],
        expectedCategory: ["features", "auth"],
        expectedCategoryFragment: "%cfeatures·auth ",
      },
      {
        label: "空白のみカテゴリ（ルートカテゴリ）",
        category: "   ",
        expectedCategory: [],
        expectedCategoryFragment: "%c %cEPUB生成に失敗しました",
      },
    ])(
      "カテゴリ指定 ($label) を正規化し、LogTape 整形結果の末尾へ構造化メタデータを付与して出力すること",
      ({ category, expectedCategory, expectedCategoryFragment }) => {
        const recording = createRecordingConsole();
        configureClientLogger(
          { NODE_ENV: "production", NEXT_PUBLIC_LOG_LEVEL: "warn" },
          { console: recording.console },
        );

        const logger = getClientLogger(category);
        const error = new Error("network error");
        logger.warn("EPUB生成に失敗しました", { error });

        expect(logger.category).toEqual(expectedCategory);
        expect(recording.calls).toHaveLength(1);
        expect(recording.calls[0]?.method).toBe("warn");
        expect(String(recording.calls[0]?.args[0])).toContain(expectedCategoryFragment);
        expect(String(recording.calls[0]?.args[0])).toContain("EPUB生成に失敗しました");
        expect(recording.calls[0]?.args.at(-1)).toEqual({ error });
      },
    );

    it("メタデータ未指定時は defaultConsoleFormatter の結果のみを出力し余分なオブジェクトを付与しないこと", () => {
      const recording = createRecordingConsole();
      configureClientLogger(
        { NODE_ENV: "development", NEXT_PUBLIC_LOG_LEVEL: "info" },
        { console: recording.console },
      );

      const logger = getClientLogger("features.auth");
      logger.info("ログアウト完了");

      expect(recording.calls).toHaveLength(1);
      expect(recording.calls[0]?.method).toBe("info");
      expect(recording.calls[0]?.args).toHaveLength(6);
      expect(String(recording.calls[0]?.args[0])).toContain("features.auth");
      expect(String(recording.calls[0]?.args[0])).toContain("ログアウト完了");
    });

    it("console 未指定時は既定環境変数とグローバル console の対応メソッドへ委譲すること", () => {
      setClientLogEnv({ nodeEnv: "production", publicLogLevel: undefined });
      const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      configureClientLogger();
      const logger = getClientLogger("features.feed-filter");
      logger.info("情報ログ");
      logger.warn("警告ログ", { status: 502 });
      logger.error("エラーログ", { reason: "timeout" });

      expect(infoSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0]?.[0])).toContain("警告ログ");
      expect(warnSpy.mock.calls[0]?.at(-1)).toEqual({ status: 502 });
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(String(errorSpy.mock.calls[0]?.[0])).toContain("エラーログ");
      expect(errorSpy.mock.calls[0]?.at(-1)).toEqual({ reason: "timeout" });
    });
  });

  describe("制限付き環境・SSR / Node 共存時の安全性", () => {
    it.each<{
      label: string;
      hasErrorMethod: boolean;
      expectedErrorArgs: unknown[];
    }>([
      {
        label: "すべてのコンソールメソッドが欠落した空オブジェクト",
        hasErrorMethod: false,
        expectedErrorArgs: [],
      },
      {
        label: "error メソッドのみ存在する部分コンソール",
        hasErrorMethod: true,
        expectedErrorArgs: [{ code: 500 }],
      },
    ])(
      "制限付き WebView ($label) でも例外を送出せず安全に処理すること",
      ({ hasErrorMethod, expectedErrorArgs }) => {
        const errorMock = vi.fn();
        const restrictedConsole: Partial<Console> = hasErrorMethod ? { error: errorMock } : {};
        configureClientLogger(
          { NODE_ENV: "development", NEXT_PUBLIC_LOG_LEVEL: "debug" },
          { console: restrictedConsole },
        );
        const logger = getClientLogger("features.auth");

        expect(() => {
          logger.debug("debug");
          logger.info("info");
          logger.warn("warn skipped");
          logger.error("error emitted", { code: 500 });
        }).not.toThrow();

        expect(errorMock.mock.calls.map((args) => args.at(-1))).toEqual(expectedErrorArgs);
      },
    );

    it("グローバル console が存在しない環境でも構成・出力時に例外を送出しないこと", () => {
      const originalConsoleDescriptor = Object.getOwnPropertyDescriptor(globalThis, "console");
      Object.defineProperty(globalThis, "console", {
        value: undefined,
        configurable: true,
        writable: true,
      });

      try {
        expect(() => {
          configureClientLogger({ NODE_ENV: "development", NEXT_PUBLIC_LOG_LEVEL: "debug" });
          const logger = getClientLogger("features.auth");
          logger.error("no console available", { reason: "restricted" });
        }).not.toThrow();
      } finally {
        if (originalConsoleDescriptor) {
          Object.defineProperty(globalThis, "console", originalConsoleDescriptor);
        }
      }
    });

    it("Node / SSR 環境でのモジュール読み込み時に既存のサーバー側 LogTape 構成を上書きしないこと", async () => {
      const records: LogRecord[] = [];
      configureSync({
        reset: true,
        sinks: {
          serverSentinel: (record) => records.push(record),
        },
        loggers: [
          { category: [], lowestLevel: "debug", sinks: ["serverSentinel"] },
          {
            category: ["logtape", "meta"],
            lowestLevel: "warning",
            sinks: ["serverSentinel"],
            parentSinks: "override",
          },
        ],
      });

      vi.resetModules();
      const reloadedModule = await import("@/lib/client/logger");
      reloadedModule.getClientLogger("ssr.check").info("server-side log", { phase: "ssr" });

      expect(records).toHaveLength(1);
      expect(records[0]?.category).toEqual(["ssr.check"]);
      expect(records[0]?.properties).toEqual({ phase: "ssr" });
    });
  });
});
