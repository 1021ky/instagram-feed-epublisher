/**
 * @file Oxlint CLI 実実行スモークテスト用の共通ヘルパーおよび診断型定義。
 */
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** リポジトリルートの絶対パス */
export const repoRootDir = path.resolve(import.meta.dirname, "..");

/** 実 CLI スモークテストで使用する `oxlint` 実行バイナリパス */
export const oxlintBinPath = path.join(
  repoRootDir,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "oxlint.cmd" : "oxlint",
);

/** Oxlint `--format json` が出力する 1 件の診断オブジェクト */
export interface OxlintDiagnostic {
  code?: string;
  severity?: string;
  message?: string;
  filename?: string;
}

/** Oxlint `--format json` のルート出力構造 */
export interface OxlintJsonReport {
  diagnostics?: OxlintDiagnostic[];
}

/**
 * 指定された作業ディレクトリから実際の `oxlint` CLI を `--format json` で実行し、
 * `baseDir` 相対の POSIX パスごとのエラー診断一覧を返す。
 *
 * @param cwd - `oxlint` コマンドを実行する作業ディレクトリ
 * @param configArgs - `-c` 等の設定ファイル指定引数
 * @param targetPaths - 検査対象ファイルパスの配列
 * @param baseDir - 返却マップのキーを相対化する基準ディレクトリ（既定: リポジトリルート）
 * @returns `baseDir` 相対の POSIX ファイルパスをキーとするエラー診断配列マップ
 */
export async function runOxlintCli(
  cwd: string,
  configArgs: string[],
  targetPaths: string[],
  baseDir: string = repoRootDir,
): Promise<Map<string, OxlintDiagnostic[]>> {
  let stdout = "";
  try {
    const result = await execFileAsync(
      oxlintBinPath,
      [...configArgs, "--format", "json", ...targetPaths],
      {
        cwd,
        maxBuffer: 10 * 1024 * 1024,
      },
    );
    stdout = result.stdout;
  } catch (error) {
    const execError = error as { stdout?: string; stderr?: string; message?: string };
    if (typeof execError.stdout === "string" && execError.stdout.trim().startsWith("{")) {
      stdout = execError.stdout;
    } else {
      throw new Error(
        `oxlint CLI execution failed unexpectedly: ${execError.stderr || execError.message || String(error)}`,
      );
    }
  }

  const parsed = JSON.parse(stdout) as OxlintJsonReport;
  const byFile = new Map<string, OxlintDiagnostic[]>();

  for (const diagnostic of parsed.diagnostics ?? []) {
    if (diagnostic.severity !== "error" || !diagnostic.filename) {
      continue;
    }
    const absoluteFile = path.resolve(cwd, diagnostic.filename);
    const key = path.relative(baseDir, absoluteFile).replaceAll("\\", "/");
    byFile.getOrInsertComputed(key, () => []).push(diagnostic);
  }

  return byFile;
}
