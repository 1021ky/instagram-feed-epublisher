/**
 * @file キャッシュおよびビルド生成物の削除スクリプト
 * Next.js のビルド成果物およびキャッシュディレクトリ（.next / .next-e2e）を安全に削除します。
 */
import { existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** 削除対象となる Next.js のビルド出力ディレクトリ名一覧 */
export const CLEAN_TARGET_DIR_NAMES = [".next", ".next-e2e"];

/**
 * 現在のモジュールが CLI エントリポイントとして直接実行されたかを判定する。
 * @returns 直接実行された場合は true
 */
function isMainModule() {
  return process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href;
}

/**
 * 指定されたベースディレクトリ配下の Next.js ビルド・E2E キャッシュディレクトリを削除する。
 * @param {string} [baseDir] - 対象ディレクトリを探索する基準パス（既定値はリポジトリルート）
 * @param {Pick<Console, "info">} [consoleRef] - ログ出力先のコンソールオブジェクト
 * @returns {string[]} 実際に削除されたディレクトリ名の一覧
 */
export function cleanNextDistDirs(
  baseDir = resolve(import.meta.dirname, ".."),
  consoleRef = console,
) {
  const removed = [];

  for (const dirName of CLEAN_TARGET_DIR_NAMES) {
    const targetDir = resolve(baseDir, dirName);
    if (existsSync(targetDir)) {
      rmSync(targetDir, { recursive: true, force: true });
      consoleRef.info(`✅ ${dirName} ディレクトリを削除しました。`);
      removed.push(dirName);
    } else {
      consoleRef.info(`ℹ️ ${dirName} ディレクトリは存在しません。`);
    }
  }

  return removed;
}

if (isMainModule()) {
  cleanNextDistDirs();
}
