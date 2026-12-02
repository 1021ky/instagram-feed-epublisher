import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ClientConsoleSink,
  type ClientLogMethod,
  getClientLogger,
  shouldEmitClientLog,
} from "@/lib/client/logger";
import type { ClientLogLevel } from "@/lib/env";

/** テスト前後で復元するための元の NODE_ENV */
const originalNodeEnv = process.env.NODE_ENV;
/** テスト前後で復元するための元の NEXT_PUBLIC_LOG_LEVEL */
const originalPublicLogLevel = process.env.NEXT_PUBLIC_LOG_LEVEL;

/**
 * 出力呼び出しを記録するテスト用コンソールシンクを生成する。
 */
function createRecordingSink() {
  const calls: Array<{ method: ClientLogMethod; args: unknown[] }> = [];
  const sink: ClientConsoleSink = {
    debug: (...args) => calls.push({ method: "debug", args }),
    info: (...args) => calls.push({ method: "info", args }),
    warn: (...args) => calls.push({ method: "warn", args }),
    error: (...args) => calls.push({ method: "error", args }),
  };
  return { sink, calls };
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
    setClientLogEnv({
      nodeEnv: originalNodeEnv,
      publicLogLevel: originalPublicLogLevel,
    });
    vi.restoreAllMocks();
  });

  describe("ログレベル判定 (shouldEmitClientLog)", () => {
    it.each<{
      label: string;
      configuredLevel: ClientLogLevel;
      expectedMethods: ClientLogMethod[];
    }>([
      {
        label: "debug 設定時は全レベルを出力",
        configuredLevel: "debug",
        expectedMethods: ["debug", "info", "warn", "error"],
      },
      {
        label: "info 設定時は info 以上を出力",
        configuredLevel: "info",
        expectedMethods: ["info", "warn", "error"],
      },
      {
        label: "warn 設定時は warn と error のみを出力",
        configuredLevel: "warn",
        expectedMethods: ["warn", "error"],
      },
      {
        label: "error 設定時は error のみを出力",
        configuredLevel: "error",
        expectedMethods: ["error"],
      },
      {
        label: "silent 設定時は全レベルを抑止",
        configuredLevel: "silent",
        expectedMethods: [],
      },
    ])("$label すること", ({ configuredLevel, expectedMethods }) => {
      const allMethods: ClientLogMethod[] = ["debug", "info", "warn", "error"];
      const emitted = allMethods.filter((method) => shouldEmitClientLog(method, configuredLevel));
      expect(emitted).toEqual(expectedMethods);
    });
  });

  describe("環境変数による出力レベル制御 (NODE_ENV / NEXT_PUBLIC_LOG_LEVEL)", () => {
    it.each<{
      label: string;
      nodeEnv: string | undefined;
      publicLogLevel: string | undefined;
      expectedMethods: ClientLogMethod[];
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
      setClientLogEnv({ nodeEnv, publicLogLevel });
      const { sink, calls } = createRecordingSink();
      const logger = getClientLogger("features.feed-filter", { sink });

      logger.debug("debug message");
      logger.info("info message");
      logger.warn("warn message");
      logger.error("error message");

      expect(calls.map((entry) => entry.method)).toEqual(expectedMethods);
    });
  });

  describe("メッセージ整形・メタデータ・デフォルト console 出力", () => {
    it.each([
      {
        label: "単一文字列カテゴリ",
        category: "features.epub-export",
        expectedMessage: "[features.epub-export] EPUB生成に失敗しました",
      },
      {
        label: "配列カテゴリ（ドット結合）",
        category: ["features", "auth", "flow"],
        expectedMessage: "[features.auth.flow] EPUB生成に失敗しました",
      },
      {
        label: "空文字列カテゴリ（接頭辞なし）",
        category: "   ",
        expectedMessage: "EPUB生成に失敗しました",
      },
    ])(
      "カテゴリ指定 ($label) に応じた整形メッセージを出力すること",
      ({ category, expectedMessage }) => {
        const { sink, calls } = createRecordingSink();
        const logger = getClientLogger(category, { level: "warn", sink });
        const error = new Error("network error");

        logger.warn("EPUB生成に失敗しました", { error });

        expect(calls).toEqual([
          {
            method: "warn",
            args: [expectedMessage, { error }],
          },
        ]);
      },
    );

    it("メタデータ未指定時はメッセージ引数 1 つのみで出力すること", () => {
      const { sink, calls } = createRecordingSink();
      const logger = getClientLogger("features.auth", { level: "info", sink });

      logger.info("ログアウト完了");

      expect(calls).toEqual([
        {
          method: "info",
          args: ["[features.auth] ログアウト完了"],
        },
      ]);
    });

    it("sink 未指定時はグローバル console の対応メソッドへ委譲すること", () => {
      setClientLogEnv({ nodeEnv: "production", publicLogLevel: undefined });
      const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const logger = getClientLogger("features.feed-filter");
      logger.info("情報ログ");
      logger.warn("警告ログ", { status: 502 });
      logger.error("エラーログ", { reason: "timeout" });

      expect(infoSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith("[features.feed-filter] 警告ログ", { status: 502 });
      expect(errorSpy).toHaveBeenCalledWith("[features.feed-filter] エラーログ", {
        reason: "timeout",
      });
    });

    it("制限付き WebView 等でコンソールメソッドが欠落していても例外を送出しないこと", () => {
      const errorMock = vi.fn();
      const emptySinkLogger = getClientLogger("features.auth", { level: "debug", sink: {} });
      const partialSinkLogger = getClientLogger("features.auth", {
        level: "debug",
        sink: { error: errorMock },
      });

      expect(() => {
        emptySinkLogger.debug("debug");
        emptySinkLogger.info("info");
        emptySinkLogger.warn("warn");
        emptySinkLogger.error("error", { reason: "unavailable" });
        partialSinkLogger.warn("warn skipped");
        partialSinkLogger.error("error emitted", { code: 500 });
      }).not.toThrow();

      expect(errorMock).toHaveBeenCalledWith("[features.auth] error emitted", { code: 500 });
    });
  });
});
