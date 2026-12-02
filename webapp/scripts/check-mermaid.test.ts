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
      label: "Mermaid の構文エラー出力 (Parse error)",
      output: "Error: Parse error on line 3: Syntax error in text",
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

  it("ブラウザが正常起動し Mermaid 構文エラーのみで失敗した場合はブラウザ案内ではなく構文エラーを出力する", () => {
    const { consoleRef, stdoutRef, stderrRef } = createIoStubs();
    const spawnSyncRef = vi.fn().mockReturnValue({
      status: 1,
      stdout: "",
      stderr: "Error: Parse error on line 2: Syntax error in text",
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

    expect(exitCode).toBe(1);
    const errorMessage = String(consoleRef.error.mock.calls[0]?.[0] ?? "");
    expect(errorMessage).toContain("構文検証に失敗しました");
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
