#!/usr/bin/env node
/**
 * @file Mermaid 図面（.mmd）の構文およびレンダリング検証スクリプト。
 * Chrome / Chromium の検出や Puppeteer 起動に失敗した際は、
 * インストール方法および PUPPETEER_EXECUTABLE_PATH の設定手順を日本語で案内します。
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(import.meta.dirname, "..");
const webappDir = repoRoot;

/** OS ごとの標準 Chrome / Chromium 実行ファイル候補パス一覧 */
export const DEFAULT_BROWSER_CANDIDATE_PATHS = [
  "/usr/bin/google-chrome",
  "/usr/bin/chromium-browser",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
];

/** Puppeteer / Chrome 起動失敗を示すエラー出力パターン一覧 */
const BROWSER_LAUNCH_ERROR_PATTERNS = [
  /could not find (?:chrome|chromium|chrome-headless-shell)/i,
  /cannot find (?:browser|chrome|chromium)/i,
  /chromium revision is not downloaded/i,
  /browser was not found at the configured executablepath/i,
  /tried to find the browser at the configured path/i,
  /failed to launch the browser process/i,
  /unable to launch browser/i,
  /an [`'"]?executablepath[`'"]? must be specified/i,
  /puppeteer browsers install/i,
  /no usable sandbox/i,
  /error while loading shared libraries/i,
  /spawn\b.*(?:chrome|chromium)\b.*\b(?:enoent|eacces)/i,
];

/**
 * 現在のモジュールが CLI エントリポイントとして直接実行されたかを判定する。
 * @returns 直接実行された場合は true
 */
function isMainModule() {
  return process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href;
}

/**
 * 環境変数 PUPPETEER_EXECUTABLE_PATH または OS 標準パスからブラウザ実行ファイルを解決する。
 * @param {{
 *   env?: Record<string, string | undefined>;
 *   candidatePaths?: readonly string[];
 *   existsSyncRef?: (path: string) => boolean;
 * }} [options] - 環境変数・候補パス・存在確認関数の差し替えオプション
 * @returns {{ executablePath: string | null; invalidEnvPath: string | null }} 解決された実行ファイルパスと、無効な環境変数パス（該当する場合）
 */
export function resolveBrowserExecutablePath({
  env = process.env,
  candidatePaths = DEFAULT_BROWSER_CANDIDATE_PATHS,
  existsSyncRef = existsSync,
} = {}) {
  const configuredPath = env.PUPPETEER_EXECUTABLE_PATH?.trim();

  if (configuredPath) {
    if (existsSyncRef(configuredPath)) {
      return { executablePath: configuredPath, invalidEnvPath: null };
    }
    return { executablePath: null, invalidEnvPath: configuredPath };
  }

  const detectedPath = candidatePaths.find((path) => Boolean(path) && existsSyncRef(path)) ?? null;
  return { executablePath: detectedPath, invalidEnvPath: null };
}

/**
 * mmdc のエラー出力が Chrome / Chromium 未検出や Puppeteer 起動失敗によるものか判定する。
 * @param outputText - mmdc の標準出力・標準エラーの結合文字列
 * @returns ブラウザ未検出・起動失敗に該当する場合は true
 */
export function isPuppeteerBrowserLaunchError(outputText) {
  if (typeof outputText !== "string" || outputText.length === 0) {
    return false;
  }
  return BROWSER_LAUNCH_ERROR_PATTERNS.some((pattern) => pattern.test(outputText));
}

/**
 * Chrome / Chromium 未検出・Puppeteer 起動失敗時の日本語エラー案内メッセージを生成する。
 * @param {{ invalidEnvPath?: string | null; executablePath?: string | null }} [options] - 失敗状況の詳細（無効な環境変数パス、検出されたパス）
 * @returns {string} 対処手順を含む日本語エラーメッセージ
 */
export function formatBrowserGuidanceMessage({
  invalidEnvPath = null,
  executablePath = null,
} = {}) {
  const headerLines = invalidEnvPath
    ? [
        "❌ 環境変数 PUPPETEER_EXECUTABLE_PATH に指定された Chrome / Chromium の実行ファイルが見つかりません:",
        `   ${invalidEnvPath}`,
        "",
        "有効なブラウザ実行ファイルパスを指定するか、環境変数を解除してから再実行してください。",
      ]
    : [
        "❌ Mermaid 図面の検証に必要な Chrome / Chromium が見つからないか、Puppeteer のブラウザ起動に失敗しました。",
        ...(executablePath ? [`   検出されたブラウザパス: ${executablePath}`] : []),
      ];

  const guidanceLines = [
    "",
    "以下のいずれかの方法でブラウザを準備してください:",
    "  1. OS に Google Chrome または Chromium をインストールする",
    "     - macOS: brew install --cask google-chrome",
    "     - Ubuntu / Debian: sudo apt-get update && sudo apt-get install -y chromium（または chromium-browser / Google Chrome）",
    "  2. Puppeteer 用のブラウザをインストールする",
    "     - pnpm dlx puppeteer browsers install chrome",
    "     - （ヘッドレス専用の場合）pnpm dlx puppeteer browsers install chrome-headless-shell",
    "  3. インストール済みブラウザのパスを環境変数 PUPPETEER_EXECUTABLE_PATH に指定して実行する",
    "     - Linux 例: PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome pnpm check:mermaid",
    '     - macOS 例: PUPPETEER_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" pnpm check:mermaid',
  ];

  return [...headerLines, ...guidanceLines].join("\n");
}

/**
 * 対象の Mermaid 図面ファイル群を mmdc で検証し、終了コードを返す。
 * @param {{
 *   argv?: string[];
 *   cwd?: string;
 *   env?: Record<string, string | undefined>;
 *   candidatePaths?: readonly string[];
 *   existsSyncRef?: (path: string) => boolean;
 *   spawnSyncRef?: typeof spawnSync;
 *   consoleRef?: Pick<Console, "log" | "error">;
 *   stdoutRef?: { write: (chunk: string) => unknown };
 *   stderrRef?: { write: (chunk: string) => unknown };
 * }} [options] - CLI 引数・環境変数・外部コマンド実行の差し替えオプション
 * @returns {number} 終了コード（0: 成功、0 以外: 失敗）
 */
export function runCheckMermaid({
  argv = process.argv.slice(2),
  cwd = process.cwd(),
  env = process.env,
  candidatePaths = DEFAULT_BROWSER_CANDIDATE_PATHS,
  existsSyncRef = existsSync,
  spawnSyncRef = spawnSync,
  consoleRef = console,
  stdoutRef = process.stdout,
  stderrRef = process.stderr,
} = {}) {
  const { executablePath, invalidEnvPath } = resolveBrowserExecutablePath({
    env,
    candidatePaths,
    existsSyncRef,
  });

  if (invalidEnvPath) {
    consoleRef.error(formatBrowserGuidanceMessage({ invalidEnvPath }));
    return 1;
  }

  let targetFiles = [...argv];

  if (targetFiles.length === 0) {
    const designdocDir = join(repoRoot, "docs/designdoc");
    if (existsSyncRef(designdocDir)) {
      targetFiles = readdirSync(designdocDir)
        .filter((file) => file.endsWith(".mmd"))
        .map((file) => join(designdocDir, file));
    }
  }

  if (targetFiles.length === 0) {
    consoleRef.log("No .mmd files found to check.");
    return 0;
  }

  // Puppeteer config with sandbox args for CI/Docker compatibility
  const tempConfigDir = mkdtempSync(join(tmpdir(), "mermaid-check-"));
  const puppeteerConfigPath = join(tempConfigDir, "puppeteer-config.json");

  try {
    writeFileSync(
      puppeteerConfigPath,
      JSON.stringify({
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
        ...(executablePath ? { executablePath } : {}),
      }),
    );

    consoleRef.log(`Checking ${targetFiles.length} Mermaid diagram(s)...`);

    for (const file of targetFiles) {
      const absPath = resolve(cwd, file);
      const outPath = join(tempConfigDir, "temp-output.svg");
      consoleRef.log(`  Validating: ${file}`);

      const result = spawnSyncRef(
        "pnpm",
        [
          "--dir",
          webappDir,
          "exec",
          "mmdc",
          "-p",
          puppeteerConfigPath,
          "-i",
          absPath,
          "-o",
          outPath,
        ],
        {
          cwd: repoRoot,
          env,
          encoding: "utf8",
        },
      );

      if (result.stdout) {
        stdoutRef.write(result.stdout);
      }
      if (result.stderr) {
        stderrRef.write(result.stderr);
      }

      if (result.error) {
        consoleRef.error(
          `❌ Mermaid 検証コマンド（pnpm / mmdc）の起動に失敗しました: ${result.error.message}`,
        );
        return 1;
      }

      if (result.status !== 0) {
        const combinedOutput = [result.stdout ?? "", result.stderr ?? ""]
          .filter(Boolean)
          .join("\n");

        const shouldShowBrowserGuidance =
          isPuppeteerBrowserLaunchError(combinedOutput) ||
          (!executablePath && combinedOutput.trim().length === 0);

        if (shouldShowBrowserGuidance) {
          consoleRef.error(`\n${formatBrowserGuidanceMessage({ executablePath })}`);
        } else {
          consoleRef.error(`❌ Mermaid 図面の検証に失敗しました: ${file}`);
        }

        return typeof result.status === "number" && result.status !== 0 ? result.status : 1;
      }
    }

    consoleRef.log("✅ All Mermaid diagram(s) passed validation.");
    return 0;
  } finally {
    try {
      rmSync(tempConfigDir, { recursive: true, force: true });
    } catch {}
  }
}

if (isMainModule()) {
  const exitCode = runCheckMermaid();
  process.exit(exitCode);
}
