---
name: vitest-test-authoring
description: >-
  Standard Operating Procedure (Agent-SOP) for authoring, modifying, and self-reviewing
  Vitest unit and integration tests (*.test.ts, *.test.tsx) in webapp/. Activate this skill
  whenever creating or updating any unit test or integration test.
---

# Vitest 単体・結合テスト実装 SOP

## Overview

`webapp/` 配下の単体テスト・結合テスト（`*.test.ts`, `*.test.tsx`）を新規作成または更新する際の必須手順（Standard Operating Procedure）を定義します。テスト表記言語の統一（`describe` / `it` / `test` すべて日本語）、一時的なテスト番号表記の禁止、因子分析に基づく境界値網羅、およびテスト分離を担保します。

## Steps

### 1. テストケース表記規約（日本語必須・一時番号禁止）

すべてのテストスイート名・テストケース名を、仕様書としてそのまま読める日本語で記述します。

**Constraints:**

- **`describe(...)` も `it(...)` / `test(...)` もすべて日本語で記述すること（MUST）**。
- `it.each(...)` / `test.each(...)` のテンプレート文字列およびテーブル内の表示用ラベル（`label` 等）、ならびに Oxlint `RuleTester` のスイート名・各テストケースの `name` プロパティも日本語で記述すること（MUST）。
- 関数名・API エンドポイント・コンポーネント名を併記する場合は、**日本語の責務・振る舞い名を主とし、識別子は括弧書き等で補助する**形式にすること（例: `describe("Instagram アクセストークン解決 (resolveInstagramAccessToken)", ...)`、`describe("ハッシュタグ候補取得 API の結合・OpenAPI 契約テスト (GET /api/instagram/hashtags)", ...)`）。
- 英語のみの `describe` や `it` / `test`（例: `describe("resolveInstagramAccessToken")`、`it("returns items on success")`、`describe("GET handler")`）を記述してはならない（MUST NOT）。
- PR や計画時の一時的な管理番号（`UT-1:`、`IT-01:`、`TC-01:`、`E2E-1:` 等）をコード上の `describe` / `it` / `test` やコメントに含めてはならない（MUST NOT）。
- 1 つの `it` / `test` ブロックには「1 つの論理的な振る舞い」のみを検証させ、無関係な複数シナリオを直列に詰め込んで `// 1. ... // 2. ...` のような手続きコメントで区切らないこと（MUST NOT）。関心事ごとに独立した `it` へ分割し、`describe` で階層化することで、失敗時にどの仕様が壊れたかをレポートから即座に判別できるようにすること（共通の前処理はヘルパー関数または `beforeEach` に切り出す）。
- テストケース名やコメントには検証対象の仕様・振る舞いのみを記述し、「古典派」「非モック」「子モック」等のテスト手法・実装詳細に関する表現を書かないこと（MUST NOT）。モック方針は本 SOP 側で担保する。
- ファイルスコープや `describe` スコープで定義するテスト用フィクスチャ・モック定数（例: `mockImageUrl`, `baseViewModel`, `samplePosts` 等）およびテスト内ヘルパー関数（例: `delay`, `createImageResponse` 等）には、`export` の有無を問わず、何を表すデータか・何を行う関数か・どの前提条件を再現しているかを簡潔な JSDoc コメントで必ず記載すること（MUST）。

### 2. 因子分析に基づくテストケース設計とパラメータ化（`it.each` 必須）

実装対象の入力因子・状態遷移・外部依存レスポンスの水準を洗い出し、漏れなくテストケースを構成します。

**Constraints:**

- 正常系だけでなく、境界値（未定義 `undefined`、空文字、空白・記号のみ、0件、上限クランプ、小数・`NaN`・`Infinity`）および異常系（HTTP エラーステータス伝播、非 JSON エラー本文、タイムアウト・リトライ境界）を因子分析で洗い出すこと（MUST）。
- **パラメータ化テストの義務付け（MUST）**:
  - 入力パラメータ（引数、クエリ、ヘッダー、User-Agent 等）だけが異なり、実行処理やアサート文の構造が同一のテストが 2 ケース以上存在する場合は、個別の `it` ブロックをコピペしたり、1 つの `it` 内に複数のアサートを直列に並べたりせず、**必ず `it.each` または `test.each` を用いてパラメータ化テストとして実装すること**。
  - 1 つの `it` 内に直列アサートを並べると、最初の 1 件で失敗した場合に後続の境界値がすべてスキップされ全体の健全性が分からなくなるため、必ずケースごとに独立実行できるようにすること。
- **パラメータ化テストの表記規約**:
  - テーブル内の要素には必ず日本語の識別・意図ラベル（`label` プロパティ等）を含めること（MUST）。
  - タイトルには `$label` や期待値埋め込みを用い、テストランナーのレポートで仕様書としてそのまま読める日本語にすること（MUST）。

### 3. テスト分離とプロジェクト固有の実装規約

テスト実行順序や外部ネットワークに依存しない決定論的なテストを実装します。

**Constraints:**

- **古典派モック方針（Small / Medium 共通・MUST）**:
  - Small テスト（`*.test.ts`, `*.test.tsx`）および Medium テスト（`*.browser.test.tsx`）のいずれにおいても、**モックはシステム境界（`globalThis.fetch`、外部 API クライアント（`graph-client` 等）、外部認証セッション、ブラウザ API 等の外部 I/O）のみに限定すること**。
  - アプリ内部のモジュール・関数・サービス・子コンポーネント同士はモックせず実物を動かして振る舞いを検証し、リファクタリング耐性を担保すること。
  - 一時ファイル出力を伴う処理（EPUB 生成・表紙画像生成等）の検証では `node:fs/promises` をモックせず、`mkdtemp(path.join(os.tmpdir(), ...))` と `finally` での `rm(..., { recursive: true, force: true })` を用いて実ファイルシステム上で検証すること。
- トップレベル `vi.mock(...)` と `afterEach(() => vi.restoreAllMocks())` を併用する場合は、`beforeEach` 内でモックのデフォルト戻り値を毎回明示的に設定し、2件目以降のテストで `undefined` になる順序依存を防ぐこと（MUST）。
- `process.env` や `globalThis.fetch` を書き換えるテストでは、元の値を退避し `afterEach` で確実に復元すること（MUST）。
- React コンポーネントのテストは以下の 2 層を使い分けること（SHOULD）：
  - **Small テスト（`*.test.tsx` / `small` プロジェクト・`pnpm test:small`）**: `react-dom/server` の `renderToStaticMarkup` を用いて静的なマークアップ・WAI-ARIA 属性・各表示バリエーションを高速検証する。
  - **Medium テスト（`*.browser.test.tsx` / `medium` プロジェクト・`pnpm test:medium` / Vitest Browser Mode）**: 実ブラウザ（Playwright Chromium）＋ Tailwind CSS 上で、クリック・入力・キーボード操作（`Escape` / 矢印キー等）・フォーカス移動・実タップ領域（`getBoundingClientRect()`）・画面内状態遷移を検証する。モックは上記古典派方針に従いシステム境界のみに限定する。
  - サーバー（Next.js BFF）や認証リダイレクトまで含む一気通貫の主要導線（Large テスト・`pnpm test:large`）は Playwright E2E（`playwright-e2e-authoring` スキル）で検証する。
- Route Handler 等の結合テストで OpenAPI 定義対象エンドポイントを扱う場合は、`webapp/scripts/openapi-contract.mjs` の `assertValidOpenApiSchema` でレスポンス契約もあわせて検証すること（SHOULD）。

### 4. 品質ゲート実行とセルフレビュー

完了前に機械的チェックと表記監査を実施します。

**Constraints:**

- `pnpm test:small`、`pnpm test:medium`（`*.browser.test.tsx` を追加・変更した場合）、必要に応じて全件実行の `pnpm test`（Small → Medium → Large）、および `pnpm lint`、`pnpm format:check`、`pnpm typecheck` を実行し、すべてエラー・警告 0 件で通過することを確認すること（MUST）。
- 変更・追加したテストファイル内のすべての `describe` / `it` / `test` が日本語で記述されており、英語のみのタイトルや一時番号プレフィックスが残っていないことを目視または検索で確認すること（MUST）。

## Examples

### Good Example 1: 通常の単体テスト（日本語の `describe` + `it`、一時番号なし）

```typescript
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchHashtagSuggestions } from "@/lib/client/instagram";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("Instagram クライアント API ヘルパー", () => {
  it("fetchHashtagSuggestions が正常応答時にハッシュタグ候補一覧を返す", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        hashtags: [{ tag: "京都カフェ", count: 5, lastUsedAt: "2026-10-18T09:00:00.000Z" }],
        scannedPosts: 20,
      }),
    } as Response);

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
