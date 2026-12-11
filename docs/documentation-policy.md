# ドキュメント更新ポリシー (Documentation Policy)

本リポジトリにおけるドキュメントおよびダイアグラムの管理方針・品質基準です。
人間（開発者・コントリビューター）および AI エージェントの双方が遵守すべき共通ルールを定めます。

---

## 1. ドキュメントの配置と役割分担

| ファイル / ディレクトリ | 役割                             | 記載内容                                                                                                                                                                         |
| :---------------------- | :------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ルート `README.md`**  | **リポジトリ全体の総合ポータル** | プロジェクト概要、管理対象、ディレクトリ構成、前提環境、セットアップ・開発手順、設計書へのリンク、ロードマップ                                                                   |
| **`README.md`**         | **プロジェクト総合ガイド**       | 前提条件、セットアップ、開発コマンド、ディレクトリ構成、環境変数、E2E テストの現状                                                                                               |
| **`docs/designdoc/`**   | **設計仕様書 & Mermaid 図面**    | 詳細設計書（`designDoc.md`）、インフラ基本設計書（`infra-designdoc.md`）、ユーザーフロー図（`flowchart LR.mmd`）、ER図（`erDiagram.mmd`）、シーケンス図（`sequenceDiagram.mmd`） |
| **`docs/`**             | **プロジェクト規約・運用ガイド** | ドキュメント更新ポリシーなどの共通ガイドライン                                                                                                                                   |

---

## 2. コード変更時のドキュメント同時更新原則

機能追加やリファクタリング等の変更を行う際は、**コードと同時にドキュメントも更新する** ことを必須とします。

1. **仕様変更・機能追加時**:
   - `docs/designdoc/designDoc.md` の要件・機能一覧・モジュール構成を更新する。
   - 外部仕様に関わる場合は ルート `README.md` も更新する。
2. **データフロー・API 変更時**:
   - 認証や API 通信シーケンスの変更は `docs/designdoc/sequenceDiagram.mmd` を更新する。
   - ユーザー操作フローの変更は `docs/designdoc/flowchart LR.mmd` を更新する。
3. **データモデル変更時**:
   - テーブルやセッション構造の変更は `docs/designdoc/erDiagram.mmd` を更新する。
4. **環境変数・前提ツールの追加・変更時**:
   - ルート `README.md` の「前提環境」および「環境変数の設定」テーブルを更新する。
5. **ディレクトリ構成の変更時**:
   - リポジトリ最上位の構成変更時は `README.md` のディレクトリツリーを更新する。

---

## 3. 品質基準と自動検証

ドキュメントおよび図面は、常に以下の品質基準（警告・エラーゼロ）を満たす必要があります。

### A. Markdown ファイル (`*.md`)

- **フォーマット**: `oxfmt` による一貫したスタイル整形
- **静的解析 (Lint)**: `markdownlint-cli2` による構文チェック（警告・エラー 0 件）
  - 見出し（MD022）やリスト（MD032）の前後に適切な空行を配置すること。
  - 行長（MD013）およびインラインHTML（MD033）はプロジェクト設定（`.markdownlint-cli2.jsonc`）で緩和されています。

### B. Mermaid 図面 (`*.mmd`)

- **構文・変換検証**: `@mermaid-js/mermaid-cli`（`mmdc` コマンド）を用いてパースおよび画像変換が正常に成功すること。
- 変換検証コマンド: `pnpm check:mermaid`

### C. 依存ライブラリのバージョン固定方針 (Exact Version Pinning)

- **原則固定**: 開発用 (`devDependencies`) および本番用 (`dependencies`) を問わず、利用する外部ライブラリはキャレット（`^`）やチルダ（`~`）を付与せず、動作検証済みの**安定した特定バージョン番号（Exact Version）に固定**して管理します。
- **都度アップデート**: ライブラリの更新は自動マイナーアップデートに任せず、動作検証と型チェックを行った上で意図して明示的に更新します。
- **`.npmrc` 設定**: ルートの `.npmrc` に `save-exact=true` を設定し、`pnpm add` 時に自動で固定バージョンが記録されるよう統一しています。

---

## 4. 実行コマンド一覧

プロジェクトルートで以下のコマンドを実行できます：

```bash
# 全種別のリントチェック（コード + Markdown + OpenAPI）
pnpm lint

# Markdown のリントチェック
pnpm lint:md

# Markdown のリント自動修正
pnpm lint:md:fix

# Markdown / ソースコードのフォーマット
pnpm format

# フォーマット・型・Mermaid の一括チェック
pnpm check

# フォーマットチェックのみ
pnpm format:check

# Mermaid 図面の変換チェック（ブラウザ未検出時は日本語で導入・PUPPETEER_EXECUTABLE_PATH を案内）
pnpm check:mermaid

# 完了前フル検証ゲート（clean -> lint -> check -> build -> test -> docker:build）
pnpm verify

# キャッシュ削除なしのフル検証（pnpm dev 並行起動中の途中確認用）
pnpm verify:no_clean
```

---

## 5. CI / Git フックによる品質保証

- **Pre-commit Hooks (`.husky/pre-commit` + `lint-staged`)**:
  コミット時にステージされた `.md` ファイルに対して `oxfmt` と `markdownlint-cli2 --fix` が自動実行され、`.mmd` ファイルに対して `check-mermaid.mjs` による検証が自動実行されます。
- **Pre-push Hooks (`.husky/pre-push`)**:
  `git push` 前に `pnpm verify` が自動実行され、コード・ドキュメント・Mermaid・ビルド・全テストの通過を強制します。
- **GitHub Actions CI (`document-ci.yml`)**:
  Pull Request および `main` への push 時に、Markdown リント・フォーマットチェック・Mermaid 構文検証・OpenAPI リントが必須チェックとして自動実行されます。
