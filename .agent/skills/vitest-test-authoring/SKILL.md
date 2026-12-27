---
name: vitest-test-authoring
description: >-
  Standard Operating Procedure (Agent-SOP) for authoring, modifying, and self-reviewing
  Vitest unit and integration tests (*.test.ts, *.test.tsx) in . Activate this skill
  whenever creating or updating any unit test or integration test.
---

# Vitest 単体・結合テスト実装 SOP

## Overview

単体テスト・結合テスト（`*.test.ts`, `*.test.tsx`）を新規作成または更新する際の必須手順（Standard Operating Procedure）を定義します。テスト表記言語の統一（`describe` / `it` / `test` すべて日本語）、一時的なテスト番号表記の禁止、因子分析に基づく境界値網羅、およびテスト分離を担保します。

## Steps

### 1. テストケース表記規約（日本語必須・一時番号禁止）

すべてのテストスイート名・テストケース名を、仕様書としてそのまま読める日本語で記述します（英語のみのタイトルや一時採番 `UT-`/`IT-`/`TC-`/`E2E-` は `pnpm lint` で機械検知されます）。

**Constraints:**

- **`describe(...)` も `it(...)` / `test(...)` もすべて日本語で記述すること（MUST）**。
- `it.each(...)` / `test.each(...)` の説明テンプレート（テンプレート文字列自体にも日本語を含めること）およびテーブル内の表示用ラベル（`label` 等）、ならびに Oxlint `RuleTester` のスイート名・各テストケースの `name` プロパティも日本語で記述すること（MUST）。
- 関数名・API エンドポイント・コンポーネント名を併記する場合は、**日本語の責務・振る舞い名を主とし、識別子は括弧書き等で補助する**形式にすること（例: `describe("Instagram アクセストークン解決 (resolveInstagramAccessToken)", ...)`）。
- 1 つの `it` / `test` ブロックには「1 つの論理的な振る舞い」のみを検証させ、無関係な複数シナリオを直列に詰め込んで `// 1. ... // 2. ...` のような手続きコメントで区切らないこと（MUST NOT）。関心事ごとに独立した `it` へ分割し、`describe` で階層化する（共通の前処理はヘルパー関数または `beforeEach` に切り出す）。
- テストケース名やコメントには検証対象の仕様・振る舞いのみを記述し、「古典派」「非モック」「子モック」等のテスト手法・実装詳細に関する表現を書かないこと（MUST NOT）。
- ファイルスコープや `describe` スコープで定義するテスト用フィクスチャ・モック定数およびテスト内ヘルパー関数には、`export` の有無を問わず、何を表すデータか・何を行う関数かを簡潔な JSDoc コメントで必ず記載すること（MUST）。

### 2. 因子分析に基づくテストケース設計とパラメータ化（`it.each` 必須）

実装対象の入力因子・状態遷移・外部依存レスポンスの水準を洗い出し、漏れなくテストケースを構成します。

**Constraints:**

- 正常系だけでなく、境界値（未定義 `undefined`、空文字、空白・記号のみ、0件、上限クランプ、小数・`NaN`・`Infinity`）および異常系（HTTP エラーステータス伝播、非 JSON エラー本文、タイムアウト・リトライ境界）を因子分析で洗い出すこと（MUST）。
- **パラメータ化テストの義務付け（MUST）**:
  - 入力パラメータ（引数、クエリ、ヘッダー、User-Agent 等）だけが異なり、実行処理やアサート文の構造が同一のテストが 2 ケース以上存在する場合は、個別の `it` ブロックをコピペしたり、1 つの `it` 内に複数のアサートを直列に並べたりせず、**必ず `it.each` または `test.each` を用いてパラメータ化テストとして実装すること**。
  - パラメータ間で分岐させて `if` 内に `expect` を置くのではなく、無条件アサートで表現するか、検証構造が異なる場合は独立した `it` へ分割すること（条件付き `expect` や `for` ループ内テスト定義は `pnpm lint` でエラー検知される）。
- **パラメータ化テストの表記規約**:
  - テーブル内の要素には必ず日本語の識別・意図ラベル（`label` プロパティ等）を含め、タイトルテンプレート自体にも日本語を記述しつつ `$label` を展開すること（MUST）。

### 3. テスト分離とプロジェクト固有の実装規約

テスト実行順序や外部ネットワークに依存しない決定論的なテストを実装します。

**Constraints:**

- **古典派モック方針（Small / Medium 共通・MUST）**:
  - モックはシステム境界（HTTP 通信は **MSW**、外部 API クライアント（`graph-client` 等）、外部認証セッション、ブラウザ API 等の外部 I/O）のみに限定すること。
  - HTTP 通信の差し替えは `globalThis.fetch` への直接代入・`vi.stubGlobal("fetch", ...)`・`Object.defineProperty(..., "fetch", ...)`・`vi.spyOn(globalThis, "fetch")` を使用せず（`pnpm lint` の `testing/no-global-fetch-mock` で禁止）、Small は `test-fakes/msw/server.ts` の `mswServer.use(...)`、Medium（Browser Mode）は `test-fakes/msw/browser.ts` の `mswWorker.use(...)` と `http.*` / `HttpResponse.*` を使用すること（MUST）。
  - ハンドラは `vitest.setup.ts` / `vitest.browser.setup.ts` の `afterEach` で `resetHandlers()` により自動復元される。
  - アプリ内部のモジュール・関数・サービス・子コンポーネント同士はモックせず実物を動かして振る舞いを検証し、リファクタリング耐性を担保すること。
  - 一時ファイル出力を伴う処理（EPUB 生成・表紙画像生成等）の検証では `node:fs/promises` / `fs/promises` をモックせず（`pnpm lint` で禁止）、`mkdtemp(path.join(os.tmpdir(), ...))` と `finally` での `rm(..., { recursive: true, force: true })` を用いて実ファイルシステム上で検証すること。
- トップレベル `vi.mock(...)` と `afterEach(() => vi.restoreAllMocks())` を併用する場合は、`beforeEach` 内でモックのデフォルト戻り値を毎回明示的に設定し、2件目以降のテストで `undefined` になる順序依存を防ぐこと（MUST）。
- `process.env` を書き換えるテストでは、元の値を退避し `afterEach` で確実に復元すること（MUST）。
- React コンポーネントのテストは以下の 2 層を使い分けること（SHOULD）：
  - **Small テスト（`*.test.tsx` / `pnpm test:small`）**: `react-dom/server` の `renderToStaticMarkup` を用いて静的なマークアップ・WAI-ARIA 属性・各表示バリエーションを高速検証する。
  - **Medium テスト（`*.browser.test.tsx` / `pnpm test:medium` / Vitest Browser Mode）**: 実ブラウザ（Playwright Chromium）＋ Tailwind CSS 上で、クリック・入力・キーボード操作・フォーカス移動・実タップ領域・画面内状態遷移を検証する。
  - サーバー（Next.js BFF）や認証リダイレクトまで含む一気通貫の主要導線（Large テスト・`pnpm test:large`）は Playwright E2E（`playwright-e2e-authoring` スキル）で検証する。
- Route Handler 等の結合テストで OpenAPI 定義対象エンドポイントを扱う場合は、`scripts/openapi-contract.mjs`（`yaml` + `ajv/dist/2020` + `ajv-formats`）の `assertValidOpenApiSchema` で実 HTTP レスポンス JSON の OpenAPI 仕様準拠チェックもあわせて実施すること（SHOULD）。

### 4. 品質ゲート実行とセルフレビュー

完了前に機械検証ゲートを実行し、機械検知できない設計品質をセルフレビューします。

**Constraints:**

- テスト品質（`.only` / `.skip`、条件付き `expect`、重複タイトル、フック／`expect` 配置・構文、コメントアウト済みテスト、`for` ループ内テスト定義）、テスト表記（日本語タイトル必須・一時採番禁止）、`node:fs/promises` モック禁止、`globalThis.fetch` 等の直接モック禁止（`testing/no-global-fetch-mock`）、および未使用 `oxlint-disable` 残存は `pnpm lint`（設定正本: `.oxlintrc.json`）で機械検証される。
- `pnpm test:small`、`pnpm test:medium`（`*.browser.test.tsx` を追加・変更した場合）、必要に応じて `pnpm verify` を実行し、全ステップがエラー・新規警告 0 件で通過することを確認すること（MUST）。
- セルフレビューでは機械検知できない観点（境界値の網羅、直列アサート・コピペ `it` の排除、内部モジュール非モック、1 テスト 1 責務、`RuleTester` ケース名やコメントの日本語統一・一時採番残存なし）を確認すること（MUST）。

## Examples

### Good Example 1: 通常の単体テスト（MSW 使用・日本語の `describe` + `it`、一時番号なし）

```typescript
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { fetchHashtagSuggestions } from "@/lib/client/instagram";
import { mswWorker } from "../../../test-fakes/msw/browser";

describe("Instagram クライアント API ヘルパー", () => {
  it("fetchHashtagSuggestions が正常応答時にハッシュタグ候補一覧を返す", async () => {
    mswWorker.use(
      http.get("/api/instagram/hashtags", () =>
        HttpResponse.json({
          hashtags: [{ tag: "京都カフェ", count: 5, lastUsedAt: "2026-10-18T09:00:00.000Z" }],
          scannedPosts: 20,
        }),
      ),
    );

    const result = await fetchHashtagSuggestions(10);
    expect(result).toHaveLength(1);
  });
});
```

### Good Example 2: パラメータ化テスト（`it.each`、日本語ラベル、独立実行）

```typescript
describe("ハッシュタグ件数制限の正規化 (normalizeHashtagLimit)", () => {
  it.each([
    { label: "未定義 (undefined)", raw: undefined, expected: 20 },
    { label: "空文字", raw: "", expected: 20 },
    { label: "非数文字列 ('abc')", raw: "abc", expected: 20 },
    { label: "負数 (-5)", raw: -5, expected: 20 },
    { label: "ゼロ (0)", raw: 0, expected: 20 },
    { label: "小数切り捨て (3.9 -> 3)", raw: 3.9, expected: 3 },
    { label: "通常数値 (5)", raw: 5, expected: 5 },
    { label: "上限超過クランプ (100 -> 50)", raw: 100, expected: 50 },
  ])("入力が $label の場合に $expected を返すこと", ({ raw, expected }) => {
    expect(normalizeHashtagLimit(raw)).toBe(expected);
  });
});
```

### Bad Example 1: 英語タイトル・一時番号プレフィックス（禁止）

```typescript
// ❌ NG: describe が識別子のみ（英語のみ）、it も英語、かつ一時的なテスト番号 (UT-1) が含まれている
describe("fetchHashtagSuggestions", () => {
  it("UT-1: returns hashtags on success", async () => {
    // ...
  });
});
```

### Bad Example 2: 入力違いの直列コピペアサート（パラメータ化テスト化すべきアンチパターン）

```typescript
// ❌ NG: 1 つのテスト内で異なる入力に対するアサートを直列に繰り返している。
// 最初の expect で失敗すると後続の境界値が実行されず、レポートでもどの境界値がテストされているか見えない。
it("limit クエリの各種境界値を検証する", async () => {
  const res3 = await GET(new Request("http://localhost:3100/api/instagram/hashtags?limit=3"));
  expect((await res3.json()).hashtags).toHaveLength(3);

  const resMax = await GET(new Request("http://localhost:3100/api/instagram/hashtags?limit=999"));
  expect((await resMax.json()).hashtags).toHaveLength(50);

  const resInvalid = await GET(
    new Request("http://localhost:3100/api/instagram/hashtags?limit=invalid"),
  );
  expect((await resInvalid.json()).hashtags).toHaveLength(20);
});
```
