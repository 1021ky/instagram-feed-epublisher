/**
 * @file Mermaid 検証スクリプト (scripts/check-mermaid.mjs) の単体テスト。
 */
import { describe, expect, it, vi } from "vitest";
import {
  formatBrowserGuidanceMessage,
  isPuppeteerBrowserLaunchError,
  resolveBrowserExecutablePath,
  runCheckMermaid,
} from "../../scripts/check-mermaid.mjs";

/**
 * テスト用のコンソールモックおよび標準出力バッファを生成する。
 * @returns ログ・出力を検証可能なスタブ群
 */
function createIoStubs() {
  const stdoutChunks: string[] = [];
  const stderrChunks: string[] = [];
  return {
    consoleRef: {
      log: vi.fn(),
      error: vi.fn(),
    },
    stdoutRef: {
      write: (chunk: string) => {
        stdoutChunks.push(chunk);
        return true;
      },
    },
    stderrRef: {
      write: (chunk: string) => {
        stderrChunks.push(chunk);
        return true;
      },
    },
    stdoutChunks,
    stderrChunks,
  };
}

describe("Mermaid 検証スクリプトのブラウザ実行ファイル解決 (resolveBrowserExecutablePath)", () => {
  it.each([
    {
      label: "PUPPETEER_EXECUTABLE_PATH に実在するパスが指定されている場合",
      env: { PUPPETEER_EXECUTABLE_PATH: "/custom/chrome" },
      existingPaths: new Set(["/custom/chrome", "/usr/bin/google-chrome"]),
      expected: { executablePath: "/custom/chrome", invalidEnvPath: null },
    },
    {
      label: "PUPPETEER_EXECUTABLE_PATH に存在しないパスが指定されている場合",
      env: { PUPPETEER_EXECUTABLE_PATH: "/missing/chrome" },
      existingPaths: new Set(["/usr/bin/google-chrome"]),
      expected: { executablePath: null, invalidEnvPath: "/missing/chrome" },
    },
    {
      label: "環境変数未設定で OS 標準パスに Chromium が存在する場合",
      env: {},
      existingPaths: new Set(["/usr/bin/chromium"]),
      expected: { executablePath: "/usr/bin/chromium", invalidEnvPath: null },
    },
    {
      label: "環境変数未設定で候補パスがすべて存在しない場合",
      env: {},
      existingPaths: new Set<string>(),
      expected: { executablePath: null, invalidEnvPath: null },
    },
  ])("$label に期待する解決結果を返すこと", ({ env, existingPaths, expected }) => {
    const result = resolveBrowserExecutablePath({
      env,
      existsSyncRef: (targetPath) => existingPaths.has(String(targetPath)),
    });

    expect(result).toEqual(expected);
  });
});

describe("Puppeteer ブラウザ起動失敗判定 (isPuppeteerBrowserLaunchError)", () => {
  it.each([
    {
      label: "Chrome 未検出エラー (Could not find Chrome)",
      output: "Error: Could not find Chrome (ver. 135.0.0.0). Run `npx puppeteer browsers install`",
      expected: true,
    },
    {
      label: "ブラウザ未検出エラー (Cannot find browser)",
      output: "Error: Cannot find browser binary on system",
      expected: true,
    },
    {
      label: "Chromium 未ダウンロードエラー (Chromium revision is not downloaded)",
      output: "Error: Chromium revision is not downloaded. Run npm install",
      expected: true,
    },
    {
      label: "設定パス未検出エラー (Browser was not found)",
      output: "Error: Browser was not found at the configured executablePath (/bad/chrome)",
      expected: true,
    },
    {
      label: "ブラウザプロセス起動失敗 (Failed to launch the browser process)",
      output: "Error: Failed to launch the browser process! error while loading shared libraries",
      expected: true,
    },
    {
      label: "Chrome バイナリの spawn ENOENT",
      output: "Error: spawn /usr/bin/google-chrome ENOENT",
      expected: true,
    },
    {
      label: "pnpm バイナリの spawn ENOENT",
      output: "Error: spawn pnpm ENOENT",
      expected: false,
    },
    {
      label: "Mermaid の構文エラー出力 (Parse error)",
      output: "Error: Parse error on line 3: Syntax error in text",
      expected: false,
    },
    {
      label: "Mermaid の図種未検出エラー (No diagram type detected)",
      output: "Error: No diagram type detected matching given configuration",
      expected: false,
    },
    {
      label: "Mermaid の字句解析エラー (Lexical error)",
      output: "Error: Lexical error on line 1. Unrecognized text.",
      expected: false,
    },
    {
      label: "入力ファイル未存在エラー",
      output: 'Error: Input file "docs/designdoc/missing.mmd" doesn\'t exist',
      expected: false,
    },
    {
      label: "空文字列",
      output: "",
      expected: false,
    },
  ])("$label の判定結果が $expected であること", ({ output, expected }) => {
    expect(isPuppeteerBrowserLaunchError(output)).toBe(expected);
  });
});

describe("Mermaid 検証エラー案内と実行結果 (runCheckMermaid / formatBrowserGuidanceMessage)", () => {
  it("全図面の検証に成功した場合は終了コード 0 を返す", () => {
    const { consoleRef, stdoutRef, stderrRef, stdoutChunks } = createIoStubs();
    const spawnSyncRef = vi.fn().mockReturnValue({
      status: 0,
      stdout: "Generating single mermaid chart\n",
      stderr: "",
      error: undefined,
    });

    const exitCode = runCheckMermaid({
      argv: ["docs/designdoc/erDiagram.mmd"],
      env: {},
      existsSyncRef: (targetPath) => String(targetPath) === "/usr/bin/google-chrome",
      spawnSyncRef,
      consoleRef,
      stdoutRef,
      stderrRef,
    });

    expect(exitCode).toBe(0);
    expect(spawnSyncRef).toHaveBeenCalledTimes(1);
    expect(stdoutChunks.join("")).toContain("Generating single mermaid chart");
    expect(consoleRef.error).not.toHaveBeenCalled();
    expect(consoleRef.log).toHaveBeenCalledWith("✅ All Mermaid diagram(s) passed validation.");
  });

  it("無効な PUPPETEER_EXECUTABLE_PATH が指定された場合は mmdc を起動せず日本語案内を出して終了コード 1 を返す", () => {
    const { consoleRef, stdoutRef, stderrRef } = createIoStubs();
    const spawnSyncRef = vi.fn();

    const exitCode = runCheckMermaid({
      argv: ["docs/designdoc/erDiagram.mmd"],
      env: { PUPPETEER_EXECUTABLE_PATH: "/nonexistent/chrome" },
      existsSyncRef: () => false,
      spawnSyncRef,
      consoleRef,
      stdoutRef,
      stderrRef,
    });

    expect(exitCode).toBe(1);
    expect(spawnSyncRef).not.toHaveBeenCalled();
    expect(consoleRef.error).toHaveBeenCalledTimes(1);
    const errorMessage = String(consoleRef.error.mock.calls[0]?.[0] ?? "");
    expect(errorMessage).toContain("/nonexistent/chrome");
    expect(errorMessage).toContain("PUPPETEER_EXECUTABLE_PATH");
    expect(errorMessage).toContain("puppeteer browsers install");
  });

  it("Chrome 未検出で mmdc が失敗した場合はインストール方法と PUPPETEER_EXECUTABLE_PATH 設定案内を出力する", () => {
    const { consoleRef, stdoutRef, stderrRef } = createIoStubs();
    const spawnSyncRef = vi.fn().mockReturnValue({
      status: 1,
      stdout: "",
      stderr: "Error: Could not find Chrome (ver. 135.0.0.0).",
      error: undefined,
    });

    const exitCode = runCheckMermaid({
      argv: ["docs/designdoc/erDiagram.mmd"],
      env: {},
      existsSyncRef: () => false,
      spawnSyncRef,
      consoleRef,
      stdoutRef,
      stderrRef,
    });

    expect(exitCode).toBe(1);
    expect(spawnSyncRef).toHaveBeenCalledTimes(1);
    const errorMessage = String(consoleRef.error.mock.calls[0]?.[0] ?? "");
    expect(errorMessage).toContain("Chrome / Chromium");
    expect(errorMessage).toContain("brew install --cask google-chrome");
    expect(errorMessage).toContain("PUPPETEER_EXECUTABLE_PATH");
  });

  it("ブラウザ未検出かつ mmdc が無出力で異常終了した場合はブラウザ案内を出力する", () => {
    const { consoleRef, stdoutRef, stderrRef } = createIoStubs();
    const spawnSyncRef = vi.fn().mockReturnValue({
      status: 1,
      stdout: "",
      stderr: "   ",
      error: undefined,
    });

    const exitCode = runCheckMermaid({
      argv: ["docs/designdoc/erDiagram.mmd"],
      env: {},
      existsSyncRef: () => false,
      spawnSyncRef,
      consoleRef,
      stdoutRef,
      stderrRef,
    });

    expect(exitCode).toBe(1);
    const errorMessage = String(consoleRef.error.mock.calls[0]?.[0] ?? "");
    expect(errorMessage).toContain("PUPPETEER_EXECUTABLE_PATH");
  });

  it.each([
    {
      label: "図種未検出エラー (No diagram type detected)",
      stderr: "Error: No diagram type detected matching given configuration",
    },
    {
      label: "字句解析エラー (Lexical error)",
      stderr: "Error: Lexical error on line 1. Unrecognized text.",
    },
    {
      label: "入力ファイル未存在エラー",
      stderr: 'Error: Input file "docs/designdoc/missing.mmd" doesn\'t exist',
    },
    {
      label: "構文エラー (Parse error)",
      stderr: "Error: Parse error on line 2: Syntax error in text",
    },
  ])(
    "OS ブラウザ未検出環境でも $label の場合はブラウザ案内を出さず Mermaid 検証失敗メッセージを出力する",
    ({ stderr }) => {
      const { consoleRef, stdoutRef, stderrRef } = createIoStubs();
      const spawnSyncRef = vi.fn().mockReturnValue({
        status: 1,
        stdout: "",
        stderr,
        error: undefined,
      });

      const exitCode = runCheckMermaid({
        argv: ["docs/designdoc/erDiagram.mmd"],
        env: {},
        existsSyncRef: () => false,
        spawnSyncRef,
        consoleRef,
        stdoutRef,
        stderrRef,
      });

      expect(exitCode).toBe(1);
      const errorMessage = String(consoleRef.error.mock.calls[0]?.[0] ?? "");
      expect(errorMessage).toContain("Mermaid 図面の検証に失敗しました");
      expect(errorMessage).not.toContain("PUPPETEER_EXECUTABLE_PATH");
    },
  );

  it("pnpm 実行自体の spawn ENOENT 時は Chrome 導入案内ではなくコマンド起動失敗メッセージを出力する", () => {
    const { consoleRef, stdoutRef, stderrRef } = createIoStubs();
    const spawnSyncRef = vi.fn().mockReturnValue({
      status: null,
      stdout: "",
      stderr: "",
      error: new Error("spawn pnpm ENOENT"),
    });

    const exitCode = runCheckMermaid({
      argv: ["docs/designdoc/erDiagram.mmd"],
      env: {},
      existsSyncRef: () => false,
      spawnSyncRef,
      consoleRef,
      stdoutRef,
      stderrRef,
    });

    expect(exitCode).toBe(1);
    const errorMessage = String(consoleRef.error.mock.calls[0]?.[0] ?? "");
    expect(errorMessage).toContain("pnpm / mmdc");
    expect(errorMessage).toContain("spawn pnpm ENOENT");
    expect(errorMessage).not.toContain("PUPPETEER_EXECUTABLE_PATH");
  });

  it("formatBrowserGuidanceMessage に OS 導入・Puppeteer 導入・環境変数設定のすべてが含まれる", () => {
    const message = formatBrowserGuidanceMessage({ executablePath: "/usr/bin/google-chrome" });
    expect(message).toContain("/usr/bin/google-chrome");
    expect(message).toContain("brew install --cask google-chrome");
    expect(message).toContain("apt-get install");
    expect(message).toContain("pnpm dlx puppeteer browsers install chrome");
    expect(message).toContain("PUPPETEER_EXECUTABLE_PATH");
  });
});
