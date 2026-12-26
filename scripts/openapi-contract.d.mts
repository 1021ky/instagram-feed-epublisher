/**
 * @file プレーン ESM スクリプト `openapi-contract.mjs` を TypeScript（Vitest 契約テスト等）から型安全に import するための型宣言。
 */

/**
 * 外部 Meta (Instagram) Graph API 契約仕様 YAML（`docs/openapi/instagram-graph-api.openapi.yaml`）の既定ファイルパス。
 */
export const DEFAULT_OPENAPI_SPEC_PATH: string;

/**
 * 指定パス（省略時は `DEFAULT_OPENAPI_SPEC_PATH`）の OpenAPI 3.1 YAML 仕様を `yaml` で読み込んで返す。
 *
 * @param specPath - 読み込む OpenAPI YAML ファイルのパス（任意）
 * @returns パース済みの OpenAPI 3.1 ドキュメントオブジェクト
 */
export function loadInstagramOpenApiSpec(specPath?: string): Record<string, unknown>;

/**
 * 任意の値が OpenAPI 3.1 ドキュメントの `components.schemas[schemaName]` に適合するかを
 * `ajv`（JSON Schema Draft 2020-12 + `ajv-formats`）で検証する。
 *
 * @param spec - `loadInstagramOpenApiSpec()` または `buildBffOpenApiDocument()` で得た OpenAPI 3.1 ドキュメント
 * @param schemaName - 検証対象のスキーマ名（例: `BffErrorResponse`, `GraphMediaListResponse`）
 * @param value - 検証対象のペイロード値
 * @returns 適合結果（`valid`）と違反内容一覧（`errors`）
 */
export function validateOpenApiSchema(
  spec: object,
  schemaName: string,
  value: unknown,
): {
  valid: boolean;
  errors: string[];
};

/**
 * 任意の値が OpenAPI 3.1 ドキュメントの `components.schemas[schemaName]` に適合することを表明する。
 * 契約違反がある場合は詳細メッセージ付きの `Error` を送出する。
 *
 * @param spec - `loadInstagramOpenApiSpec()` または `buildBffOpenApiDocument()` で得た OpenAPI 3.1 ドキュメント
 * @param schemaName - 検証対象のスキーマ名
 * @param value - 検証対象のペイロード値
 */
export function assertValidOpenApiSchema(spec: object, schemaName: string, value: unknown): void;
