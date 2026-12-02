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
  });
});
