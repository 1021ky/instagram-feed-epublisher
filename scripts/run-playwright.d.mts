/** プロキシ経由を除外するローカルループバックホスト一覧 */
export const LOOPBACK_NO_PROXY_HOSTS: readonly string[];

/** 既存の NO_PROXY 文字列群へループバックホストを重複なくマージする */
export function buildLoopbackNoProxyValue(...existingValues: Array<string | undefined>): string;

/** 環境変数オブジェクトのコピーへループバック除外済み NO_PROXY / no_proxy を反映して返す */
export function mergeLoopbackNoProxy(
  env?: Record<string, string | undefined>,
): Record<string, string | undefined>;

/** ループバック除外を適用して Playwright CLI を実行し終了コードを返す */
export function runPlaywright(cliArgs?: string[], env?: Record<string, string | undefined>): number;
