# ADR-0004: BFF Route Handler の責務と「引数渡し DI ＋ `composition.ts`」によるサービス疎結合化

- **ステータス**: Accepted
- **日付**: 2026-12-02
- **関連 Issue**: [#128](https://github.com/1021ky/instagram-feed-epublisher/issues/128)

## 1. 背景 (Context)

[ADR-0002](./0002-api-validation-and-openapi-architecture.md) により、Next.js BFF の Route Handler（`webapp/app/api/**/route.ts`）から入力検証・サービス処理・エラー変換を分離する標準を確立しました。

しかし、EPUB 生成のように「通常エンドポイント（`/api/epub`・認証必須・Instagram Graph API から取得）」と「デモエンドポイント（`/api/epub/demo`・認証不要・同梱サンプルから取得）」でデータ取得元だけが異なるユースケースにおいて、サービス層に類似関数（`generateFeedEpub` / `generateDemoEpub`）や個別スキーマ・型（`EpubDemoRequestBodySchema` 等）が並存する課題が見えてきました（Issue #128）。

さらに、今後は構造化ロガーなどの横断的な依存をサービス層へ確実に差し込む予定があるため、以下の 2 点を明確に定義する必要がありました。

1. **Route Handler の責務境界と Composition Root（依存の配線場所）の配置**
2. **クラスを多用しない TypeScript / Next.js App Router 環境における、サービス層疎結合化（DI）の標準方式**

## 2. Route Handler の責務と Composition Root の配置検討

### Route Handler の責務

`webapp/app/api/**/route.ts` の責務は、**HTTP 境界としての入出力変換と認証判定**に限定します。

- HTTP リクエストの受け取りおよび Zod スキーマによる入力検証
- 認証要否の判定・セッションからのアクセストークン解決（例: `/api/epub` は認証必須、`/api/epub/demo` は認証不要）
- 配線済みユースケース関数の呼び出し
- HTTP レスポンスおよび共通エラーレスポンス（`toApiErrorResponse`）の返却

### Composition Root（依存の配線場所）の比較

| 配置案                                                            | 概要                                                                                          | メリット                                                                                                                                                                                                               | デメリット                                                                                                                                          |
| :---------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| **配置案 A: `route.ts` 内で直接配線する**                         | `route.ts` が具象データソースやロガーを import し、サービス関数へ直接渡す                     | ファイル数が増えず、エンドポイントを見れば利用している具象実装が一目でわかる                                                                                                                                           | 同じユースケースを別エンドポイントやバッチから呼ぶ際に配線が重複する。`app/api/` のインフラ import 禁止ルール（Oxlint）との線引きが曖昧になりやすい |
| **配置案 B: `src/lib/` 側に `composition.ts` を分離する（採用）** | `src/lib/<domain>/composition.ts` に依存の配線を切り出し、`route.ts` は配線済み関数だけを呼ぶ | `route.ts` が常に HTTP 変換に専念でき、Oxlint ルール（`architecture/no-low-level-io-in-api-route`）と完全に整合する。ロガー等の共通依存を 1 箇所で生成して `deps` に詰められ、将来の入口追加（バッチ・CLI 等）にも強い | 依存が少ない初期段階では、配線用ファイルが 1 つ増える                                                                                               |

## 3. サービス疎結合化（DI 方式）の検討した選択肢 (Options Considered)

抽象となるポート型（例: `FetchMediaItems` や `EpubGeneratorDeps` インターフェース）は依存関係逆転の原則（DIP）に従い**使う側（Service 側）に定義する**前提のもと、以下の 4 案を比較しました。なお、案 1 と案 2 は同条件（いずれも `composition.ts` を配置し、依存を `deps` オブジェクトにまとめる構成）で比較しています。

| 案                                                                                       | 概要                                                                                                                                                   | メリット                                                                                                                                                                                                                                                                                      | デメリット                                                                                                                                                                                                 |
| :--------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **案 1: 引数渡し DI（`fn(payload, deps)`）＋ `composition.ts`（採用）**                  | サービス関数は第 2 引数で `deps` オブジェクト（関数型・インターフェース）を受け取り、`composition.ts` で具象依存（取得関数・ロガー等）を組み立てて渡す | 関数が 1 段でネストが浅く、TypeScript 初心者や他言語経験者にも直感的に読める。単体テストも `fn(payload, mockDeps)` と 1 ステップで呼べる。リクエストごとに変わる依存（`accessToken` 等）とも相性が良い。ロガー等の外側初期化は `composition.ts` 側で 1 回生成して渡せばモジュール汚染を防げる | サービス内部固有の起動時前処理（内部キャッシュ構築等）を関数内に閉じ込めにくい。同一 `deps` を使う関数が増えると `composition.ts` に中継関数が増える                                                       |
| **案 2: カリー化ファクトリ DI（`createFn(deps)(payload)`）＋ `composition.ts`**          | 1 段目のファクトリ関数で `deps` をクロージャに束縛し、業務入力だけを受け取る実行関数を返す                                                             | 起動時（組み立て時）に 1 回だけ行う内部前準備をクロージャ内に閉じ込められ、初期化忘れやモジュール状態汚染を構造的に防げる。同じ `deps` を共有する複数メソッド群をまとめて返せる                                                                                                               | 関数を返す 2 段構造になり読みにくさが増す。テストでも「生成 → 実行」の 2 ステップが必要。`accessToken` のようにリクエストごとに変わる依存が多い場合は結局毎回ファクトリ生成が必要になり恩恵が薄い          |
| **案 3: DI ライブラリ / フレームワーク導入（TSyringe・InversifyJS・Awilix・Effect 等）** | DI コンテナ（デコレータ・スコープコンテナ）や関数型エフェクトシステム（`Layer` / `Context`）で依存解決を自動化する                                     | 依存グラフが非常に深く多層な大規模バックエンドでは、配線ボイラープレートを削減し依存解決を一元管理できる（Effect では型レベルの注入漏れ検知も可能）                                                                                                                                           | 外部依存ライブラリが増える。クラス＋デコレータ（`reflect-metadata`）や独自パラダイム（`Effect.gen` / `Layer`）により書き方が大きく変わり学習・運用コストが高い。本アプリの規模では得られるメリットが小さい |
| **案 4: DI なし（サービス層内で具象モジュールを直接 import・分岐）**                     | サービス関数が `fetchGraphMedia` や `sampleDemoFeedData` を直接参照し、用途別に関数や分岐を増やす                                                      | 初期実装のコード量が最も少ない                                                                                                                                                                                                                                                                | 「通常」と「デモ」のように取得元が違うだけでサービス関数や型が重複し、サービス層が外部インフラや用途分岐を抱え込む。テスト時のモックもモジュール単位の差し替えに依存しやすい                               |

## 4. 決定 (Decision)

**「引数渡し DI（`fn(payload, deps)`）＋ `composition.ts` による Composition Root 分離」**を採用し、**DI ライブラリ / フレームワークは不採用**とします。

### 採用理由

1. **将来のロガー差し込みへの備えとモジュール汚染の回避**: 現時点では各エンドポイントが持つ依存の数は少ないものの、今後サービス層へ構造化ロガー等を差し込むことは確実です。`composition.ts` を用意してロガー等の外側リソースを 1 回生成し `deps` に詰めて渡す構成にすれば、引数渡し DI のままでもモジュールトップレベルの状態汚染を防ぎつつ安全に拡張できます。
2. **シンプルさと可読性・テスト容易性**: クラスや 2 段クロージャを使わず、通常の関数呼び出し（`generateEpub(payload, deps)`）で完結するため、コードの追いやすさと単体テストの書きやすさが最も高くなります。
3. **リクエスト単位の依存との適合性**: 本アプリでは `accessToken` などリクエストごとに変化する依存が多く、毎回ファクトリ関数を生成するカリー化よりも引数渡し DI の方が素直に表現できます。
4. **DI フレームワーク不採用の判断**: 外部依存の増加とチーム全体の書き方・学習コストの変化に対して、本プロジェクト規模（Next.js App Router BFF）で得られる恩恵が小さいため不採用とします。
5. **既存の静的アーキテクチャ制約との整合**: `composition.ts` を `src/lib/` 側に置くことで、`webapp/app/api/**/route.ts` は薄い HTTP 境界に留まり、Oxlint ルール（`architecture/no-low-level-io-in-api-route`）とも矛盾なく運用できます。

### 標準実装イメージ

```ts
// webapp/src/lib/epub/epub-generation-service.ts（ポート定義とサービス本体）
export type FetchMediaItems = (filter: FeedFilter) => Promise<InstagramMedia[]>;

export interface EpubGeneratorDeps {
  fetchItems: FetchMediaItems;
  // 将来的に logger 等の横断依存をここへ追加する
  tempPrefix: string;
}

export async function generateEpub(
  payload: NormalizedEpubRequest,
  deps: EpubGeneratorDeps,
): Promise<EpubGenerationResult> {
  const items = await deps.fetchItems(payload.filter);
  // 以降の絞り込み・選択抽出・EPUB 組版はデータ取得元に関与しない
}
```

```ts
// webapp/src/lib/epub/composition.ts（Composition Root：具象依存の配線）
export function generateDemoEpub(payload: NormalizedEpubRequest) {
  return generateEpub(payload, {
    fetchItems: async () => sampleDemoFeedData.posts,
    tempPrefix: "epub-demo-",
  });
}

export function generateFeedEpub(accessToken: string, payload: NormalizedEpubRequest) {
  return generateEpub(payload, {
    fetchItems: (filter) => fetchGraphMedia(accessToken, { filter }),
    tempPrefix: "epub-",
  });
}
```

```ts
// webapp/app/api/epub/route.ts（通常エンドポイント：認証あり）
const payload = parseEpubRequestPayload(await request.json());
const accessToken = await resolveInstagramAccessToken(request);
const result = await generateFeedEpub(accessToken, payload);

// webapp/app/api/epub/demo/route.ts（デモエンドポイント：認証不要）
const payload = parseEpubRequestPayload(await request.json());
const result = await generateDemoEpub(payload);
```

## 5. 影響・トレードオフ (Consequences)

- **段階的適用**: 本 Issue（#128）の EPUB 生成サービス・リクエストスキーマ統一・クライアント分離および今後のロガー差し込み対応から本方針を適用します。
- **カリー化ファクトリ DI の局所許容条件**: もし将来、特定のサービス内部で「依存を用いた起動時 1 回限りの内部前準備（内部キャッシュや検索インデックスの構築等）」を外部へ漏らさず閉じ込める必要が出た場合、または同一 `deps` を共有する複数メソッド群を 1 セットで束ねる必要が出た場合は、そのモジュールに限りカリー化ファクトリ（`createXxx(deps)`）の採用を許容します。
- **DI ライブラリの再検討条件**: 今後バックエンドが大規模化し、1 ユースケースの依存階層が深くなって手動配線（`composition.ts`）の保守コストが顕在化した場合は、デコレータ不要な軽量 DI コンテナ（Awilix 等）を含め再検討します。
