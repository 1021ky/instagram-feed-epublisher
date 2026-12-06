import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildBffOpenApiDocument } from "./bff-document";
import { generateBffOpenApiJsonFile } from "./generate.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiRootDir = path.resolve(import.meta.dirname, "..", "..", "app", "api");

/** Next.js App Router の Route Handler ファイル名パターン（`route.ts` / `route.tsx` / `route.js` 等） */
const ROUTE_HANDLER_FILE_PATTERN = /^route\.[cm]?[jt]sx?$/;

/** ADR-0002 の非公開方針に反する OpenAPI 仕様書配信ルート（`/api/openapi*` または配下の `openapi*` セグメント）判定パターン */
const FORBIDDEN_OPENAPI_ROUTE_PATTERN = /^\/api\/(?:.+\/)?openapi/i;

/**
 * `webapp/app/api/` 配下の Route Handler パスを再帰的に収集する。
 * `excludeAuth: true` の場合は Better Auth 管理下の `/api/auth` を除外する。
 */
function discoverApiRoutes(
  dir: string,
  options: { excludeAuth: boolean },
  prefix = "/api",
): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    // 並行実行テストが作成・削除する一時サブディレクトリとの競合時のみ安全にスキップする
    if ((error as NodeJS.ErrnoException).code === "ENOENT" && prefix !== "/api") {
      return [];
    }
    throw error;
  }

  const discovered: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (options.excludeAuth && prefix === "/api" && entry.name === "auth") {
        continue;
      }
      discovered.push(...discoverApiRoutes(fullPath, options, `${prefix}/${entry.name}`));
    } else if (entry.isFile() && ROUTE_HANDLER_FILE_PATTERN.test(entry.name)) {
      discovered.push(prefix);
    }
  }
  return discovered.sort();
}

/**
 * 指定された API ルートパスが ADR-0002 の非公開方針に反する OpenAPI 仕様書配信ルートかどうかを判定する。
 */
function isForbiddenOpenApiRoute(routePath: string): boolean {
  return FORBIDDEN_OPENAPI_ROUTE_PATTERN.test(routePath);
}

/**
 * ルート一覧から非公開方針違反の `/api/openapi*` 系ルートを抽出して返す。
 */
function findForbiddenOpenApiRoutes(routes: readonly string[]): string[] {
  return routes.filter(isForbiddenOpenApiRoute);
}

describe("BFF OpenAPI 3.1.0 ドキュメント生成 (buildBffOpenApiDocument)", () => {
  it("OpenAPI 3.1.0 メタデータ・全 BFF パス・components.schemas を含み、非公開化に伴い /api/openapi.json は含まないこと", () => {
    const doc = buildBffOpenApiDocument();

    expect(doc.openapi).toBe("3.1.0");
    expect(doc.info.title).toBe("FeedsToBook BFF API");
    expect(doc.paths?.["/api/instagram/media"]?.get).toBeDefined();
    expect(doc.paths?.["/api/instagram/hashtags"]?.get).toBeDefined();
    expect(doc.paths?.["/api/user/delete"]?.post).toBeDefined();
    expect(doc.paths?.["/api/epub"]?.post).toBeDefined();
    expect(doc.paths?.["/api/epub/demo"]?.post).toBeDefined();
    expect(doc.paths?.["/api/openapi.json"]).toBeUndefined();

    const schemas = doc.components?.schemas as Record<string, unknown> | undefined;
    expect(schemas?.BffErrorResponse).toBeDefined();
    expect(schemas?.InstagramMediaChild).toBeDefined();
    expect(schemas?.InstagramMediaItem).toBeDefined();
    expect(schemas?.InstagramMediaResponse).toBeDefined();
    expect(schemas?.HashtagSuggestion).toBeDefined();
    expect(schemas?.HashtagSuggestionsResponse).toBeDefined();
    expect(schemas?.UserDeleteResponse).toBeDefined();
    expect(schemas?.CoverThemeId).toBeDefined();
    expect(schemas?.EpubSortOrder).toBeDefined();
    expect(schemas?.EpubFeedFilter).toBeDefined();
    expect(schemas?.EpubMetadata).toBeDefined();
    expect(schemas?.EpubRequestBody).toBeDefined();
    expect(schemas?.EpubDemoRequestBody).toBeUndefined();

    const normalReqSchema = (
      doc.paths?.["/api/epub"]?.post?.requestBody as
        | { content?: { "application/json"?: { schema?: unknown } } }
        | undefined
    )?.content?.["application/json"]?.schema;
    const demoReqSchema = (
      doc.paths?.["/api/epub/demo"]?.post?.requestBody as
        | { content?: { "application/json"?: { schema?: unknown } } }
        | undefined
    )?.content?.["application/json"]?.schema;
    expect(demoReqSchema).toEqual(normalReqSchema);
  });

  it("webapp/app/api/ 配下の全 BFF Route Handler（/api/auth 除く）が OpenAPI paths に漏れなく登録されていること", () => {
    const doc = buildBffOpenApiDocument();
    const discoveredRoutes = discoverApiRoutes(apiRootDir, { excludeAuth: true });
    const documentedRoutes = Object.keys(doc.paths ?? {}).sort();

    expect(documentedRoutes).toEqual(discoveredRoutes);
  });

  it("webapp/app/api/ 配下（/api/auth 含む全ルート）および OpenAPI paths に /api/openapi* 系の仕様書配信ルートが存在しないこと", () => {
    const allApiRoutes = discoverApiRoutes(apiRootDir, { excludeAuth: false });
    const documentedRoutes = Object.keys(buildBffOpenApiDocument().paths ?? {});

    expect(findForbiddenOpenApiRoutes(allApiRoutes)).toEqual([]);
    expect(findForbiddenOpenApiRoutes(documentedRoutes)).toEqual([]);
  });

  it.each([
    {
      label: "GET /api/instagram/media",
      pathKey: "/api/instagram/media" as const,
      method: "get" as const,
      successMediaType: "application/json",
      errorStatuses: ["400", "401", "429", "502", "504", "500"],
    },
    {
      label: "GET /api/instagram/hashtags",
      pathKey: "/api/instagram/hashtags" as const,
      method: "get" as const,
      successMediaType: "application/json",
      errorStatuses: ["400", "401", "429", "502", "504", "500"],
    },
    {
      label: "POST /api/user/delete",
      pathKey: "/api/user/delete" as const,
      method: "post" as const,
      successMediaType: "application/json",
      errorStatuses: ["401", "500"],
    },
    {
      label: "POST /api/epub",
      pathKey: "/api/epub" as const,
      method: "post" as const,
      successMediaType: "application/epub+zip",
      errorStatuses: ["400", "401", "429", "502", "504", "500"],
    },
    {
      label: "POST /api/epub/demo",
      pathKey: "/api/epub/demo" as const,
      method: "post" as const,
      successMediaType: "application/epub+zip",
      errorStatuses: ["400", "500"],
    },
  ])(
    "$label が正常レスポンスおよび想定エラーレスポンスをすべて定義していること",
    ({ pathKey, method, successMediaType, errorStatuses }) => {
      const doc = buildBffOpenApiDocument();
      const operation = doc.paths?.[pathKey]?.[method];
      const responses = operation?.responses as
        | Record<string, { content?: Record<string, unknown> }>
        | undefined;

      expect(responses?.["200"]?.content?.[successMediaType]).toBeDefined();
      for (const status of errorStatuses) {
        expect(responses?.[status]?.content?.["application/json"]).toBeDefined();
      }
    },
  );
});

describe("OpenAPI 仕様書配信ルート非公開制約の検知ロジック (ADR-0002)", () => {
  /** 非公開 OpenAPI ルート判定の合成パス検証テーブル */
  const syntheticRouteCases = [
    {
      label: "仕様書ルート直下 (/api/openapi)",
      routePath: "/api/openapi",
      expected: true,
      expectedLabel: "非公開違反",
    },
    {
      label: "JSON 配信ルート (/api/openapi.json)",
      routePath: "/api/openapi.json",
      expected: true,
      expectedLabel: "非公開違反",
    },
    {
      label: "YAML 配信ルート (/api/openapi.yaml)",
      routePath: "/api/openapi.yaml",
      expected: true,
      expectedLabel: "非公開違反",
    },
    {
      label: "バージョン配下ルート (/api/openapi/v1)",
      routePath: "/api/openapi/v1",
      expected: true,
      expectedLabel: "非公開違反",
    },
    {
      label: "ハイフン付き派生ルート (/api/openapi-spec)",
      routePath: "/api/openapi-spec",
      expected: true,
      expectedLabel: "非公開違反",
    },
    {
      label: "大文字混在ルート (/api/OpenAPI.json)",
      routePath: "/api/OpenAPI.json",
      expected: true,
      expectedLabel: "非公開違反",
    },
    {
      label: "ネスト配下の仕様書ルート (/api/v1/openapi.json)",
      routePath: "/api/v1/openapi.json",
      expected: true,
      expectedLabel: "非公開違反",
    },
    {
      label: "auth 配下の仕様書ルート (/api/auth/openapi)",
      routePath: "/api/auth/openapi",
      expected: true,
      expectedLabel: "非公開違反",
    },
    {
      label: "通常の BFF ルート (/api/instagram/media)",
      routePath: "/api/instagram/media",
      expected: false,
      expectedLabel: "許可ルート",
    },
    {
      label: "通常の EPUB ルート (/api/epub/demo)",
      routePath: "/api/epub/demo",
      expected: false,
      expectedLabel: "許可ルート",
    },
    {
      label: "Better Auth ルート (/api/auth/[...all])",
      routePath: "/api/auth/[...all]",
      expected: false,
      expectedLabel: "許可ルート",
    },
    {
      label: "openapi ではない前方部分一致ルート (/api/open)",
      routePath: "/api/open",
      expected: false,
      expectedLabel: "許可ルート",
    },
  ] as const;

  it.each(syntheticRouteCases)(
    "合成ルート「$label」を $expectedLabel として判定すること",
    ({ routePath, expected }) => {
      expect(isForbiddenOpenApiRoute(routePath)).toBe(expected);
    },
  );

  /** 一時ディレクトリを用いたファイル走査＋非公開判定の検証テーブル */
  const tempFilesystemCases = [
    {
      label: "openapi/route.ts",
      relativeFile: "openapi/route.ts",
      expectedViolations: ["/api/openapi"],
    },
    {
      label: "openapi.json/route.ts",
      relativeFile: "openapi.json/route.ts",
      expectedViolations: ["/api/openapi.json"],
    },
    {
      label: "openapi/v1/route.ts",
      relativeFile: "openapi/v1/route.ts",
      expectedViolations: ["/api/openapi/v1"],
    },
    {
      label: "openapi-spec/route.tsx",
      relativeFile: "openapi-spec/route.tsx",
      expectedViolations: ["/api/openapi-spec"],
    },
    {
      label: "通常ルート instagram/media/route.ts",
      relativeFile: "instagram/media/route.ts",
      expectedViolations: [],
    },
  ] as const;

  it.each(tempFilesystemCases)(
    "一時 API ルートディレクトリに $label を配置した場合に走査と非公開判定が期待通りの違反一覧を返すこと",
    ({ relativeFile, expectedViolations }) => {
      const tempApiDir = fs.mkdtempSync(path.join(os.tmpdir(), "bff-openapi-private-test-"));
      try {
        const routeFilePath = path.join(tempApiDir, relativeFile);
        fs.mkdirSync(path.dirname(routeFilePath), { recursive: true });
        fs.writeFileSync(routeFilePath, "export async function GET() {}\n", "utf8");

        const discovered = discoverApiRoutes(tempApiDir, { excludeAuth: false });
        expect(findForbiddenOpenApiRoutes(discovered)).toEqual(expectedViolations);
      } finally {
        fs.rmSync(tempApiDir, { recursive: true, force: true });
      }
    },
  );
});

describe("BFF OpenAPI JSON ファイル出力 (generateBffOpenApiJsonFile)", () => {
  it("一時ディレクトリへ全 BFF エンドポイントを含む整形済み bff-api.openapi.json を書き出せること", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "bff-openapi-test-"));
    try {
      const { jsonPath } = await generateBffOpenApiJsonFile({ outputDir: tempDir });
      expect(fs.existsSync(jsonPath)).toBe(true);

      const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as {
        openapi: string;
        paths: Record<string, unknown>;
      };
      expect(parsed.openapi).toBe("3.1.0");
      expect(parsed.paths["/api/instagram/media"]).toBeDefined();
      expect(parsed.paths["/api/instagram/hashtags"]).toBeDefined();
      expect(parsed.paths["/api/user/delete"]).toBeDefined();
      expect(parsed.paths["/api/epub"]).toBeDefined();
      expect(parsed.paths["/api/epub/demo"]).toBeDefined();
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
