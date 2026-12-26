/**
 * @file OpenAPI 3.1 契約仕様の読み込みおよび JSON Schema Draft 2020-12 バリデーションラッパー（`yaml` + `ajv` + `ajv-formats`）。
 *
 * `docs/openapi/instagram-graph-api.openapi.yaml` のパース、および外部 Meta Graph API / 内部 BFF の
 * 実 HTTP レスポンス JSON の OpenAPI 仕様準拠チェックをローカルモックサーバー・Vitest 契約テストで共通提供する。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse as parseYaml } from "yaml";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** 外部 Meta (Instagram) Graph API 契約仕様 YAML の既定パス */
export const DEFAULT_OPENAPI_SPEC_PATH = path.resolve(
  __dirname,
  "../docs/openapi/instagram-graph-api.openapi.yaml",
);

/** Ajv へ登録する合成ルートスキーマ ID（元ドキュメントを変更せず `$ref` 解決するために使用） */
const SPEC_ROOT_ID = "https://local.openapi.spec/document.json";

/** OpenAPI ドキュメントごとの Ajv2020 インスタンスおよびコンパイル済みバリデータのキャッシュ */
const validatorCache = new WeakMap();

/**
 * 指定パスの OpenAPI 3.1 YAML 仕様を読み込み、オブジェクトへパースして返す。
 *
 * @param {string} [specPath] - 読み込む OpenAPI YAML ファイルのパス
 * @returns {Record<string, any>} パース済みの OpenAPI 仕様オブジェクト
 */
export function loadInstagramOpenApiSpec(specPath = DEFAULT_OPENAPI_SPEC_PATH) {
  const raw = fs.readFileSync(specPath, "utf8");
  const parsed = parseYaml(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("OpenAPI root document must be an object");
  }
  return /** @type {Record<string, any>} */ (parsed);
}

/**
 * 指定 OpenAPI ドキュメント用の `Ajv2020` キャッシュエントリを取得または生成する。
 *
 * @param {Record<string, any>} spec - OpenAPI 3.1 ドキュメントオブジェクト
 * @returns {{ ajv: Ajv2020; validators: Map<string, import("ajv").ValidateFunction | null> }} キャッシュエントリ
 */
function getOrCreateCacheEntry(spec) {
  let entry = validatorCache.get(spec);
  if (!entry) {
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    addFormats(ajv);
    // BFF OpenAPI 仕様の EPUB バイナリレスポンス（`format: "binary"`）を許容する
    ajv.addFormat("binary", true);
    ajv.addSchema({
      $id: SPEC_ROOT_ID,
      components: spec.components ?? {},
    });
    entry = { ajv, validators: new Map() };
    validatorCache.set(spec, entry);
  }
  return entry;
}

/**
 * `components.schemas[schemaName]` に対応するコンパイル済みバリデータを返す。
 *
 * @param {Record<string, any>} spec - OpenAPI 3.1 ドキュメントオブジェクト
 * @param {string} schemaName - 検証対象のスキーマ名
 * @returns {import("ajv").ValidateFunction | null} バリデータ関数（未定義時は `null`）
 */
function getSchemaValidator(spec, schemaName) {
  const entry = getOrCreateCacheEntry(spec);
  if (entry.validators.has(schemaName)) {
    return entry.validators.get(schemaName) ?? null;
  }

  const rootSchema = spec?.components?.schemas?.[schemaName];
  if (!rootSchema) {
    entry.validators.set(schemaName, null);
    return null;
  }

  const validator = entry.ajv.getSchema(`${SPEC_ROOT_ID}#/components/schemas/${schemaName}`);
  entry.validators.set(schemaName, validator ?? null);
  return validator ?? null;
}

/**
 * 任意の値が OpenAPI ドキュメントの `components.schemas[schemaName]` に適合するか検証する。
 *
 * @param {Record<string, any>} spec - OpenAPI 3.1 ドキュメントオブジェクト
 * @param {string} schemaName - 検証対象の `components.schemas` キー名
 * @param {unknown} value - 検証対象の JSON 値
 * @returns {{ valid: boolean; errors: string[] }} 検証結果とエラーメッセージ一覧
 */
export function validateOpenApiSchema(spec, schemaName, value) {
  const validator = getSchemaValidator(spec, schemaName);
  if (!validator) {
    return {
      valid: false,
      errors: [`Unknown OpenAPI schema: ${schemaName}`],
    };
  }

  const valid = Boolean(validator(value));
  if (valid) {
    return { valid: true, errors: [] };
  }

  const errors = (validator.errors ?? []).map((err) => {
    const pointer = err.instancePath ? `${schemaName}${err.instancePath}` : schemaName;
    return `${pointer}: ${err.message ?? "schema validation failed"}`;
  });

  return { valid: false, errors };
}

/**
 * `value` が `spec` の `components.schemas[schemaName]` に適合しない場合、詳細エラー付きで例外を送出する。
 *
 * @param {Record<string, any>} spec - OpenAPI 3.1 ドキュメントオブジェクト
 * @param {string} schemaName - 検証対象の `components.schemas` キー名
 * @param {unknown} value - 検証対象の JSON 値
 */
export function assertValidOpenApiSchema(spec, schemaName, value) {
  const result = validateOpenApiSchema(spec, schemaName, value);
  if (!result.valid) {
    throw new Error(
      `OpenAPI contract violation for ${schemaName}:\n- ${result.errors.join("\n- ")}`,
    );
  }
}
