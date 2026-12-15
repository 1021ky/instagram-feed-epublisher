/**
 * @file Playwright E2E テスト起動ラッパー。
 * プロキシ環境変数が設定された実行環境でもローカルループバック（127.0.0.1 / localhost）への
 * ヘルスチェックおよび BFF ⇔ モックサーバー間通信がプロキシに吸われないよう、
 * 既存の NO_PROXY / no_proxy を保持したままループバック対象を自動マージして Playwright を起動する。
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

/** プロキシ経由を除外すべきローカルループバックホスト一覧 */
export const LOOPBACK_NO_PROXY_HOSTS = ["127.0.0.1", "localhost"];

const require = createRequire(import.meta.url);

/**
 * 現在のモジュールが CLI エントリポイントとして直接実行されたかを判定する。
 */
function isMainModule() {
  return process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href;
}

/**
 * 既存の NO_PROXY / no_proxy 値へループバックホストを重複なくマージした文字列を生成する。
 *
 * @param existingValues - 既存の NO_PROXY / no_proxy 文字列群
 * @returns カンマ区切りに正規化された NO_PROXY 文字列
 */
export function buildLoopbackNoProxyValue(...existingValues) {
  const seen = new Set();
  const merged = [];

  /** 未登録のホスト指定のみを順序保持で追加する */
  const appendEntries = (raw) => {
    if (!raw) {
      return;
    }
    for (const part of raw.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) {
        continue;
      }
      const key = trimmed.toLowerCase();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      merged.push(trimmed);
    }
  };

  for (const value of existingValues) {
    appendEntries(value);
  }
  for (const host of LOOPBACK_NO_PROXY_HOSTS) {
    appendEntries(host);
  }

  return merged.join(",");
}

/**
 * 環境変数マップの既存設定を壊さずに NO_PROXY / no_proxy へループバックホストをマージした新オブジェクトを返す。
 *
 * @param env - 元の環境変数オブジェクト（既定値: `process.env`）
 * @returns `NO_PROXY` と `no_proxy` にループバック対象がマージされた環境変数コピー
 */
export function mergeLoopbackNoProxy(env = process.env) {
  const mergedNoProxy = buildLoopbackNoProxyValue(env.NO_PROXY, env.no_proxy);
  return {
    ...env,
    NO_PROXY: mergedNoProxy,
    no_proxy: mergedNoProxy,
  };
}

/**
 * ループバック除外を適用した環境変数で Playwright CLI（`playwright test`）を実行する。
 *
 * @param cliArgs - Playwright CLI へ転送する追加引数
 * @param env - 元の環境変数オブジェクト
 * @returns プロセス終了コード
 */
export function runPlaywright(cliArgs = process.argv.slice(2), env = process.env) {
  const playwrightCliPath = require.resolve("@playwright/test/cli");
  const mergedEnv = mergeLoopbackNoProxy(env);
  const result = spawnSync(process.execPath, [playwrightCliPath, "test", ...cliArgs], {
    stdio: "inherit",
    env: mergedEnv,
  });

  if (result.error) {
    throw result.error;
  }
  return result.status ?? 1;
}

if (isMainModule()) {
  process.exit(runPlaywright());
}
