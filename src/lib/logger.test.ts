import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { configureServerLogger, getLogger } from "@/lib/logger";

/** ANSI エスケープシーケンス開始プレフィックス (`ESC [`) */
const ANSI_CSI_PREFIX = `${String.fromCharCode(0x1b)}[`;

/**
 * メモリ上へログ出力行を蓄積するためのテスト用 Writable ストリームを生成する。
 */
function createMemoryStdout() {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(typeof chunk === "string" ? chunk : chunk.toString("utf8"));
      callback();
    },
  });
  return {
    stream,
    getOutput: () => chunks.join(""),
    getLines: () =>
      chunks
        .join("")
        .split(/\r?\n/)
        .filter((line) => line.length > 0),
  };
}

/**
 * テスト用の独立した一時ログディレクトリを作成し、終了時に必ず削除するヘルパー。
 */
async function withTempLogDir<T>(callback: (logDir: string) => Promise<T>): Promise<T> {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "logger-test-"));
  try {
    return await callback(tempDir);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

describe("サーバー構造化ロガー (logger)", () => {
  afterEach(() => {
    configureServerLogger();
  });

  describe("本番環境 (NODE_ENV=production) の Cloud Logging 向け 1 行 JSON 出力", () => {
    it.each([
      {
        label: "trace -> DEBUG",
        method: "trace" as const,
        expectedSeverity: "DEBUG",
      },
      {
        label: "debug -> DEBUG",
        method: "debug" as const,
        expectedSeverity: "DEBUG",
      },
      {
        label: "info -> INFO",
        method: "info" as const,
        expectedSeverity: "INFO",
      },
      {
        label: "warn -> WARNING",
        method: "warn" as const,
        expectedSeverity: "WARNING",
      },
      {
        label: "error -> ERROR",
        method: "error" as const,
        expectedSeverity: "ERROR",
      },
      {
        label: "fatal -> CRITICAL",
        method: "fatal" as const,
        expectedSeverity: "CRITICAL",
      },
    ])(
      "ログレベル $label が ANSI なしの 1 行 JSON と適切な severity で出力されること",
      async ({ method, expectedSeverity }) => {
        await withTempLogDir(async (logDir) => {
          const memoryStdout = createMemoryStdout();
          const configured = configureServerLogger(
            { NODE_ENV: "production", LOG_LEVEL: "trace" },
            { stdout: memoryStdout.stream, logDir },
          );

          try {
            const logger = getLogger("api.epub");
            logger[method]("EPUB 処理イベント", { itemCount: 3, requestId: "req-123" });
          } finally {
            await configured.close();
          }

          const lines = memoryStdout.getLines();
          expect(lines).toHaveLength(1);

          const rawLine = lines[0];
          expect(rawLine).not.toContain(ANSI_CSI_PREFIX);

          const parsed = JSON.parse(rawLine) as Record<string, unknown>;
          expect(parsed.severity).toBe(expectedSeverity);
          expect(parsed.category).toBe("api.epub");
          expect(parsed.message).toBe("EPUB 処理イベント");
          expect(parsed.itemCount).toBe(3);
          expect(parsed.requestId).toBe("req-123");
          expect(typeof parsed.timestamp).toBe("string");
          expect(Number.isNaN(Date.parse(String(parsed.timestamp)))).toBe(false);
          expect(await readdir(logDir)).toEqual([]);
        });
      },
    );

    it("改行を含むメッセージ・Error オブジェクト・循環参照を含むメタデータも安全な 1 行 JSON へ整形されること", async () => {
      await withTempLogDir(async (logDir) => {
        const memoryStdout = createMemoryStdout();
        const configured = configureServerLogger(
          { NODE_ENV: "production", LOG_LEVEL: "info" },
          { stdout: memoryStdout.stream, logDir },
        );

        const circular: Record<string, unknown> = { name: "loop" };
        circular.self = circular;

        try {
          const logger = getLogger(["instagram", "graph-client"]);
          logger.error("1行目\n2行目のエラー", {
            cause: new Error("upstream timeout"),
            circular,
            status: 504,
          });
        } finally {
          await configured.close();
        }

        const lines = memoryStdout.getLines();
        expect(lines).toHaveLength(1);
        expect(lines[0]).not.toContain(ANSI_CSI_PREFIX);

        const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
        expect(parsed.severity).toBe("ERROR");
        expect(parsed.category).toBe("instagram.graph-client");
        expect(parsed.message).toBe("1行目\n2行目のエラー");
        expect(parsed.status).toBe(504);
        expect(parsed.cause).toEqual(
          expect.objectContaining({
            name: "Error",
            message: "upstream timeout",
          }),
        );
        expect(parsed.circular).toEqual({ name: "loop", self: "[Circular]" });
      });
    });

    it.each([
      {
        label: "フォーマット指定子 (%d / %s / %%)",
        method: "fatal" as const,
        expectedSeverity: "CRITICAL",
        message: "進捗 %d%% / 対象 %s の処理が停止しました",
      },
      {
        label: "パーセントエンコード URL (%c3 / %d0 / %f0)",
        method: "error" as const,
        expectedSeverity: "ERROR",
        message: "画像取得失敗: https://cdn.example.com/tag/%c3%a9/%d0%9f/%f0%9f%93%b7",
      },
    ])(
      "本文に $label を含む場合でもメタデータ欠落や本文改変なく severity・category・メタデータを保持すること",
      async ({ method, expectedSeverity, message }) => {
        await withTempLogDir(async (logDir) => {
          const memoryStdout = createMemoryStdout();
          const configured = configureServerLogger(
            { NODE_ENV: "production", LOG_LEVEL: "trace" },
            { stdout: memoryStdout.stream, logDir },
          );

          try {
            const logger = getLogger("instagram.media-fetcher");
            logger[method](message, { mediaId: "media-42", retryCount: 2 });
          } finally {
            await configured.close();
          }

          const lines = memoryStdout.getLines();
          expect(lines).toHaveLength(1);

          const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
          expect(parsed.severity).toBe(expectedSeverity);
          expect(parsed.category).toBe("instagram.media-fetcher");
          expect(parsed.message).toBe(message);
          expect(parsed.mediaId).toBe("media-42");
          expect(parsed.retryCount).toBe(2);
        });
      },
    );

    it("予約キー (message / severity / category / timestamp / level) を含むメタデータでもトップレベル項目を上書きせず退避保持すること", async () => {
      await withTempLogDir(async (logDir) => {
        const memoryStdout = createMemoryStdout();
        const configured = configureServerLogger(
          { NODE_ENV: "production", LOG_LEVEL: "info" },
          { stdout: memoryStdout.stream, logDir },
        );

        try {
          const logger = getLogger("api.epub");
          logger.error("EPUB 生成エラー", {
            message: "caller-message",
            severity: "DEBUG",
            category: "fake.category",
            timestamp: "2000-01-01T00:00:00.000Z",
            level: "silly",
            requestId: "req-999",
          });
        } finally {
          await configured.close();
        }

        const lines = memoryStdout.getLines();
        expect(lines).toHaveLength(1);

        const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
        expect(parsed.severity).toBe("ERROR");
        expect(parsed.category).toBe("api.epub");
        expect(parsed.message).toBe("EPUB 生成エラー");
        expect(parsed.timestamp).not.toBe("2000-01-01T00:00:00.000Z");
        expect(Number.isNaN(Date.parse(String(parsed.timestamp)))).toBe(false);
        expect(parsed.requestId).toBe("req-999");
        expect(parsed.meta).toEqual({
          message: "caller-message",
          severity: "DEBUG",
          category: "fake.category",
          timestamp: "2000-01-01T00:00:00.000Z",
          level: "silly",
        });
      });
    });

    it("Date・URL・RegExp・Set・Map および Error の cause・循環 cause・独自列挙プロパティを JSON へ安全に展開すること", async () => {
      await withTempLogDir(async (logDir) => {
        const memoryStdout = createMemoryStdout();
        const configured = configureServerLogger(
          { NODE_ENV: "production", LOG_LEVEL: "info" },
          { stdout: memoryStdout.stream, logDir },
        );

        /** 独自列挙プロパティを持つカスタム例外を再現するためのヘルパー */
        class UpstreamApiError extends Error {
          readonly status: number;
          readonly code: number;
          readonly subcode: number;
          readonly recommendedHttpStatus: number;

          constructor(message: string, options?: { cause?: unknown }) {
            super(message, options);
            this.name = "UpstreamApiError";
            this.status = 429;
            this.code = 4;
            this.subcode = 100;
            this.recommendedHttpStatus = 429;
          }
        }

        const rootCause = new Error("socket hang up") as Error & {
          code?: string;
          syscall?: string;
        };
        rootCause.code = "ECONNRESET";
        rootCause.syscall = "read";
        const upstreamError = new UpstreamApiError("rate limit exceeded", { cause: rootCause });

        const circularErrorA = new Error("cycle A") as Error & { cause?: unknown };
        const circularErrorB = new Error("cycle B", { cause: circularErrorA });
        circularErrorA.cause = circularErrorB;

        try {
          const logger = getLogger("instagram.meta-api-client");
          logger.error("メタデータ展開確認", {
            validDate: new Date("2026-12-02T12:34:56.789Z"),
            invalidDate: new Date("invalid-date"),
            endpoint: new URL("https://graph.instagram.com/v21.0/me/media?limit=20"),
            pattern: /^#[a-z0-9_]+$/i,
            tags: new Set(["京都カフェ", "写真集"]),
            headers: new Map<string, unknown>([
              ["x-ratelimit-remaining", 0],
              ["retry-after", 60],
            ]),
            upstreamError,
            circularError: circularErrorA,
          });
        } finally {
          await configured.close();
        }

        const lines = memoryStdout.getLines();
        expect(lines).toHaveLength(1);

        const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
        expect(parsed.validDate).toBe("2026-12-02T12:34:56.789Z");
        expect(parsed.invalidDate).toBeNull();
        expect(parsed.endpoint).toBe("https://graph.instagram.com/v21.0/me/media?limit=20");
        expect(parsed.pattern).toBe("/^#[a-z0-9_]+$/i");
        expect(parsed.tags).toEqual(["京都カフェ", "写真集"]);
        expect(parsed.headers).toEqual({
          "x-ratelimit-remaining": 0,
          "retry-after": 60,
        });
        expect(parsed.upstreamError).toEqual(
          expect.objectContaining({
            name: "UpstreamApiError",
            message: "rate limit exceeded",
            status: 429,
            code: 4,
            subcode: 100,
            recommendedHttpStatus: 429,
            cause: expect.objectContaining({
              name: "Error",
              message: "socket hang up",
              code: "ECONNRESET",
              syscall: "read",
            }),
          }),
        );
        expect(parsed.circularError).toEqual(
          expect.objectContaining({
            name: "Error",
            message: "cycle A",
            cause: expect.objectContaining({
              name: "Error",
              message: "cycle B",
              cause: "[Circular]",
            }),
          }),
        );
      });
    });

    it("本番環境で LOG_LEVEL=warning 指定時は info 以下を抑止し warning 以上のみ出力すること", async () => {
      await withTempLogDir(async (logDir) => {
        const memoryStdout = createMemoryStdout();
        const configured = configureServerLogger(
          { NODE_ENV: "production", LOG_LEVEL: "warning" },
          { stdout: memoryStdout.stream, logDir },
        );

        try {
          const logger = getLogger("api.instagram.media");
          logger.debug("デバッグログ");
          logger.info("情報ログ");
          logger.warn("警告ログ", { retry: 1 });
          logger.error("エラーログ", { status: 502 });
        } finally {
          await configured.close();
        }

        const parsedLines = memoryStdout
          .getLines()
          .map((line) => JSON.parse(line) as Record<string, unknown>);
        expect(parsedLines).toHaveLength(2);
        expect(parsedLines.map((entry) => entry.severity)).toEqual(["WARNING", "ERROR"]);
      });
    });

    it("DEL および C1 制御文字 (U+007F–U+009F) を JSON \\uXXXX へエスケープしつつ JSON.parse 往復同一性を保つこと", async () => {
      await withTempLogDir(async (logDir) => {
        const memoryStdout = createMemoryStdout();
        const configured = configureServerLogger(
          { NODE_ENV: "production", LOG_LEVEL: "info" },
          { stdout: memoryStdout.stream, logDir },
        );

        const rawMessage = `制御文字テスト${String.fromCharCode(0x7f)}${String.fromCharCode(0x9b)}31m${String.fromCharCode(0x9d)}0;title`;

        try {
          getLogger("api.epub").warn(rawMessage, {
            detail: `val${String.fromCharCode(0x80)}${String.fromCharCode(0x9f)}`,
          });
        } finally {
          await configured.close();
        }

        const lines = memoryStdout.getLines();
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain("\\u007f");
        expect(lines[0]).toContain("\\u009b");
        expect(lines[0]).toContain("\\u009d");
        expect(lines[0]).toContain("\\u0080");
        expect(lines[0]).toContain("\\u009f");

        const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
        expect(parsed.message).toBe(rawMessage);
        expect(parsed.detail).toBe(`val${String.fromCharCode(0x80)}${String.fromCharCode(0x9f)}`);
      });
    });

    it("logtape.meta カテゴリへの警告ログがルートシンクへ二重出力されないこと", async () => {
      await withTempLogDir(async (logDir) => {
        const memoryStdout = createMemoryStdout();
        const configured = configureServerLogger(
          { NODE_ENV: "production", LOG_LEVEL: "info" },
          { stdout: memoryStdout.stream, logDir },
        );

        try {
          getLogger(["logtape", "meta"]).warn("meta warning check");
        } finally {
          await configured.close();
        }

        const lines = memoryStdout.getLines();
        expect(lines).toHaveLength(1);
        const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
        expect(parsed.category).toBe("logtape.meta");
        expect(parsed.severity).toBe("WARNING");
        expect(parsed.message).toBe("meta warning check");
      });
    });
  });

  describe("ログ抑止 (NODE_ENV=test / LOG_LEVEL=silent)", () => {
    it.each([
      {
        label: "開発環境かつ LOG_LEVEL=silent (E2E 実行想定)",
        env: { NODE_ENV: "development", LOG_LEVEL: "silent" },
      },
      {
        label: "本番環境かつ LOG_LEVEL=silent",
        env: { NODE_ENV: "production", LOG_LEVEL: "silent" },
      },
      {
        label: "テスト環境 (NODE_ENV=test) かつ LOG_LEVEL 未指定",
        env: { NODE_ENV: "test" },
      },
      {
        label: "テスト環境 (NODE_ENV=test) かつ LOG_LEVEL=debug 指定時でも抑止",
        env: { NODE_ENV: "test", LOG_LEVEL: "debug" },
      },
    ])("$label では stdout 出力および日次ファイル作成が完全に抑止されること", async ({ env }) => {
      await withTempLogDir(async (logDir) => {
        const memoryStdout = createMemoryStdout();
        const configured = configureServerLogger(env, {
          stdout: memoryStdout.stream,
          logDir,
        });

        try {
          const logger = getLogger("api.auth");
          logger.debug("debug noise");
          logger.info("info noise");
          logger.warn("warn noise");
          logger.error("error noise");
          logger.fatal("fatal noise");
        } finally {
          await configured.close();
        }

        expect(memoryStdout.getOutput()).toBe("");
        expect(await readdir(logDir)).toEqual([]);
      });
    });
  });

  describe("開発環境 (NODE_ENV=development) の出力", () => {
    it("LOG_LEVEL=info 時はコンソール出力と日次 JSON ログファイル出力の両方を行うこと", async () => {
      await withTempLogDir(async (logDir) => {
        const memoryStdout = createMemoryStdout();
        const configured = configureServerLogger(
          { NODE_ENV: "development", LOG_LEVEL: "info" },
          { stdout: memoryStdout.stream, logDir },
        );

        try {
          const logger = getLogger("api.auth");
          logger.info("Auth request", { method: "GET" });
        } finally {
          await configured.close();
        }

        expect(memoryStdout.getOutput()).toContain("[api.auth] Auth request");

        const files = await readdir(logDir);
        expect(files).toHaveLength(1);
        expect(files[0]).toMatch(/^\d{4}-\d{2}-\d{2}\.log$/);

        const content = await readFile(path.join(logDir, files[0]), "utf8");
        const lines = content.split(/\r?\n/).filter((line) => line.length > 0);
        expect(lines).toHaveLength(1);
        const fileEntry = JSON.parse(lines[0]) as Record<string, unknown>;
        expect(fileEntry.message).toBe("[api.auth] Auth request");
        expect(fileEntry.method).toBe("GET");
      });
    });

    it("logDir が未作成のネストされたディレクトリでも自動作成して日次ログファイルを出力すること", async () => {
      await withTempLogDir(async (baseDir) => {
        const nestedLogDir = path.join(baseDir, "nested", "logs");
        const memoryStdout = createMemoryStdout();
        const configured = configureServerLogger(
          { NODE_ENV: "development", LOG_LEVEL: "info" },
          { stdout: memoryStdout.stream, logDir: nestedLogDir },
        );

        try {
          getLogger("api.auth").info("Nested log directory test", { ok: true });
        } finally {
          await configured.close();
        }

        const files = await readdir(nestedLogDir);
        expect(files).toHaveLength(1);
        expect(files[0]).toMatch(/^\d{4}-\d{2}-\d{2}\.log$/);
        const content = await readFile(path.join(nestedLogDir, files[0]), "utf8");
        const fileEntry = JSON.parse(content.trim()) as Record<string, unknown>;
        expect(fileEntry.message).toBe("[api.auth] Nested log directory test");
        expect(fileEntry.ok).toBe(true);
      });
    });
    it("開発環境コンソール出力ではメッセージ・カテゴリの危険な制御文字・ANSI シーケンスを無害化すること", async () => {
      await withTempLogDir(async (logDir) => {
        const memoryStdout = createMemoryStdout();
        const configured = configureServerLogger(
          { NODE_ENV: "development", LOG_LEVEL: "info" },
          { stdout: memoryStdout.stream, logDir },
        );

        const esc = String.fromCharCode(0x1b);
        const csi8Bit = String.fromCharCode(0x9b);

        try {
          getLogger(`cat${esc}[31m\nspoof`).info(`clear${esc}[2J hidden${esc}[8m c1${csi8Bit}31m`);
        } finally {
          await configured.close();
        }

        const output = memoryStdout.getOutput();
        expect(output).toContain("[cat\\x1b[31m\\nspoof]");
        expect(output).toContain(`clear\\x1b[2J hidden${esc}[8m c1\\x9b31m${esc}[0m`);
        expect(output).not.toContain(`${esc}[2J`);
        expect(output).not.toContain(csi8Bit);
      });
    });
  });
});
