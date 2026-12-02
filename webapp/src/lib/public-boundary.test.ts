/**
 * @file `src/lib/` のサーバー専用公開口（`index.server.ts` / `logger.ts`）に `import "server-only"` ガードが宣言され、サーバーテスト環境で正常に読み込めることを検証する単体テスト。
 */
import fs from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** `src/lib/` のルートディレクトリパス */
const libRootDir = path.resolve(process.cwd(), "src", "lib");

/**
 * `webapp/src/lib/` 配下の全 `index.server.ts` ファイルを再帰的に収集し、`src/lib/...` 相対パス一覧を返す。
 */
function discoverServerIndexFiles(dir: string): string[] {
  const discovered: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      discovered.push(...discoverServerIndexFiles(fullPath));
    } else if (entry.isFile() && entry.name === "index.server.ts") {
      discovered.push(path.relative(process.cwd(), fullPath).replaceAll("\\", "/"));
    }
  }
  return discovered.sort();
}

/** `import "server-only"` ガードを必須とするサーバー専用公開モジュール一覧 */
const serverOnlyEntrypoints = [
  {
    label: "認証ドメインサーバー公開口 (auth/index.server.ts)",
    relativePath: "src/lib/auth/index.server.ts",
    load: () => import("@/lib/auth/index.server"),
    expectedExports: ["auth", "clearBetterAuthCookies", "resolveInstagramAccessToken"],
  },
  {
    label: "EPUB ドメインサーバー公開口 (epub/index.server.ts)",
    relativePath: "src/lib/epub/index.server.ts",
    load: () => import("@/lib/epub/index.server"),
    expectedExports: [
      "createEpubDownloadResponse",
      "generateDemoEpub",
      "generateFeedEpub",
      "parseEpubRequestPayload",
    ],
  },
  {
    label: "HTTP 境界サーバー公開口 (http/index.server.ts)",
    relativePath: "src/lib/http/index.server.ts",
    load: () => import("@/lib/http/index.server"),
    expectedExports: ["resolveApiErrorStatus", "toApiErrorResponse"],
  },
  {
    label: "Instagram ドメインサーバー公開口 (instagram/index.server.ts)",
    relativePath: "src/lib/instagram/index.server.ts",
    load: () => import("@/lib/instagram/index.server"),
    expectedExports: [
      "fetchFilteredInstagramMedia",
      "fetchHashtagSuggestionsForUser",
      "InstagramGraphApiError",
      "parseInstagramHashtagsQuery",
      "parseInstagramMediaQuery",
    ],
  },
  {
    label: "構造化ロガー基盤 (logger.ts)",
    relativePath: "src/lib/logger.ts",
    load: () => import("@/lib/logger"),
    expectedExports: ["getLogger"],
  },
] as const;

describe("src/lib サーバー専用公開口の server-only ガード検証", () => {
  it("src/lib 配下に存在するすべての index.server.ts が検証一覧へ漏れなく登録されていること", () => {
    const discovered = discoverServerIndexFiles(libRootDir);
    const registered = serverOnlyEntrypoints
      .map((entry) => entry.relativePath)
      .filter((relativePath) => relativePath.endsWith("/index.server.ts"))
      .sort();

    expect(discovered).toEqual(registered);
  });

  it.each(serverOnlyEntrypoints)(
    "$label が先頭で server-only を import し、サーバー環境で公開シンボルを提供すること",
    async ({ relativePath, load, expectedExports }) => {
      const source = await readFile(path.resolve(process.cwd(), relativePath), "utf8");
      expect(source).toMatch(/^\s*(?:\/\*[\s\S]*?\*\/\s*)*import\s+["']server-only["'];/);

      const mod = (await load()) as Record<string, unknown>;
      for (const symbol of expectedExports) {
        expect(mod[symbol]).toBeDefined();
      }
    },
  );
});
