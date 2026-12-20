/**
 * @file `src/lib/` のクライアント共用公開口（`index.ts`）がブラウザ環境で安全に読み込め、`server-only` および各サーバー専用公開口がブラウザ側からの読み込みを拒否することを検証する結合テスト。
 */
import { describe, expect, it } from "vitest";

/** クライアント共用公開口ごとに期待される代表的な公開エクスポート名 */
const clientPublicEntrypoints = [
  {
    label: "認証ドメイン共用公開口 (@/lib/auth)",
    load: () => import("@/lib/auth"),
    expectedExports: ["UserDeleteResponseSchema"],
  },
  {
    label: "デモデータ公開口 (@/lib/demo)",
    load: () => import("@/lib/demo"),
    expectedExports: ["sampleDemoFeedData"],
  },
  {
    label: "EPUB ドメイン共用公開口 (@/lib/epub)",
    load: () => import("@/lib/epub"),
    expectedExports: [
      "COVER_THEMES",
      "DEFAULT_CHAPTER_TITLE_TEMPLATE",
      "EpubRequestBodySchema",
      "validateChapterTitleTemplate",
      "validateEpubTitle",
    ],
  },
  {
    label: "フォーマット・ソート公開口 (@/lib/format)",
    load: () => import("@/lib/format"),
    expectedExports: ["DEFAULT_TIME_ZONE", "formatDateTimeJP", "sortItemsByTimestamp"],
  },
  {
    label: "HTTP 契約共用公開口 (@/lib/http)",
    load: () => import("@/lib/http"),
    expectedExports: ["ApiErrorResponseSchema", "ApiUnauthorizedError", "ApiValidationError"],
  },
  {
    label: "Instagram ドメイン共用公開口 (@/lib/instagram)",
    load: () => import("@/lib/instagram"),
    expectedExports: [
      "applyFeedFilter",
      "extractHashtagsFromPosts",
      "listCarouselMediaEntries",
      "validateFeedFilter",
    ],
  },
] as const;

/** ブラウザ環境からの読み込みが拒否されるべきサーバー専用公開口の実パス一覧 */
const serverOnlyEntrypointPaths = [
  {
    label: "認証ドメインサーバー公開口 (/src/lib/auth/index.server.ts)",
    modulePath: "/src/lib/auth/index.server.ts",
  },
  {
    label: "EPUB ドメインサーバー公開口 (/src/lib/epub/index.server.ts)",
    modulePath: "/src/lib/epub/index.server.ts",
  },
  {
    label: "HTTP 境界サーバー公開口 (/src/lib/http/index.server.ts)",
    modulePath: "/src/lib/http/index.server.ts",
  },
  {
    label: "Instagram ドメインサーバー公開口 (/src/lib/instagram/index.server.ts)",
    modulePath: "/src/lib/instagram/index.server.ts",
  },
  {
    label: "構造化ロガー基盤 (/src/lib/logger.ts)",
    modulePath: "/src/lib/logger.ts",
  },
] as const;

describe("src/lib 公開境界のブラウザ環境検証 (client-safe index.ts / server-only)", () => {
  it.each(clientPublicEntrypoints)(
    "$label がブラウザ環境で server-only に抵触せず読み込めること",
    async ({ load, expectedExports }) => {
      const mod = (await load()) as Record<string, unknown>;
      for (const symbol of expectedExports) {
        expect(mod[symbol]).toBeDefined();
      }
    },
  );

  it("server-only パッケージはブラウザ（Client Component）環境からの読み込みを例外で拒否すること", async () => {
    await expect(import("server-only")).rejects.toThrow(
      /This module cannot be imported from a Client Component module/,
    );
  });

  it.each(serverOnlyEntrypointPaths)(
    "$label の実モジュールはブラウザ環境からの動的読み込みを拒否すること",
    async ({ modulePath }) => {
      await expect(import(/* @vite-ignore */ modulePath)).rejects.toThrow();
    },
  );
});
