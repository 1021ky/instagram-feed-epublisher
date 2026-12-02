import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildBffOpenApiDocument } from "./bff-document";
import { generateBffOpenApiJsonFile } from "./generate.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiRootDir = path.resolve(__dirname, "..", "..", "app", "api");

/**
 * `webapp/app/api/` 配下の全 Route Handler パスを再帰的に収集する（Better Auth 管理下の `/api/auth` は除外）。
 */
function discoverBffApiRoutes(dir: string, prefix = "/api"): string[] {
  const discovered: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (prefix === "/api" && entry.name === "auth") {
        continue;
      }
      discovered.push(...discoverBffApiRoutes(fullPath, `${prefix}/${entry.name}`));
    } else if (entry.isFile() && entry.name === "route.ts") {
      discovered.push(prefix);
    }
  }
  return discovered.sort();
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
    const discoveredRoutes = discoverBffApiRoutes(apiRootDir);
    const documentedRoutes = Object.keys(doc.paths ?? {}).sort();

    expect(documentedRoutes).toEqual(discoveredRoutes);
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
