---
name: staged-upgrade-workflow
description: >-
  Standard Operating Procedure (Agent-SOP) for executing dependency updates (Dependabot
  batches, major library upgrades, Node.js/Docker runtime migrations) and post-upgrade
  codebase improvements/slimming safely and incrementally. Activate this skill whenever
  triaging or applying Dependabot PRs, upgrading frameworks/runtimes/linters/test tools,
  or implementing follow-up modernization issues that leverage new features to reduce
  custom code and maintenance cost.
---

# 段階的アップデート・改善ワークフロー SOP

## Overview

複数の依存関係アップデート（Dependabot PR 群・メジャー更新・Node.js / Docker 基盤統一）や、アップデートで得られた新機能を活用したコード改善・スリム化を、**デグレを起こさず・レビューしやすい小単位で・レビュー待ちによる手戻りを抑えて完遂する** ための標準手順（Agent-SOP）を定義します。

本スキルは以下の 4 原則を軸とし、複数 PR を積み上げる場面では [Stacked PR 運用 SOP (`.agent/skills/stacked-pr/SKILL.md`)](../stacked-pr/SKILL.md) と連携します。

1. **Step 0 による先回りの安全網構築**: 本体作業の前に検証パイプラインやビルド前提の穴を塞ぐ。
2. **リスク・競合度順のトリアージと小スタック／並列分割**: 波及の小さいものから処理し、長大な直列スタックを避ける。
3. **既存テストによる振る舞い不変の担保**: アップデート PR は既存仕様を変えず、`pnpm verify`（先頭の `pnpm clean` 含む）で不変性を証明する。
4. **改善・コード量削減の別 Issue 切り出し**: 新機能の活用（特に独自実装・設定の削除によるメンテナンスコスト削減）は無理に同梱せず、専用 Issue に分離して着実に回収する。

## Parameters

- **target_scope** (required): 対象となる Dependabot PR 群、更新対象パッケージ／ランタイム、または改善親 Issue。
- **followup_issue_title_format** (optional, default: `"XXXのXXX機能の対応検討をする"`): アップデートに伴う新機能・コード削減候補を切り出す際の Issue タイトル形式。
- **merge_actor** (optional, default: `"human"`): マージ実施者（原則として人間がレビューし、スタック時は下から **Create a merge commit** でマージ）。

## Steps

### 1. Step 0: 先回りの安全網・前提整備の切り出し

アップデートや改修の本体に着手する前に、後続の作業全体で繰り返し効く検証ゲートやビルド設定の不足がないかを点検します。

**Why:** 依存更新の途中でビルドスクリプト許可漏れや Docker ビルド未検証が発覚すると、全 PR の作り直しになります。先に安全網を 1 本の小さな PR として整備しておくことで、以降の全 PR を機械的検証だけで安心して進められます。

**Constraints:**

- 着手時に以下を点検し、不足がある場合は **Step 0（前提整備 PR）** として最初に独立 PR を作成し、`pnpm verify` と CI を通過させること（MUST）：
  - パッケージマネージャ設定（`pnpm-workspace.yaml` の `allowBuilds` 等）や Git フック（`.husky/*`）の実行環境互換性
  - 更新対象の影響を受ける検証コマンド（`docker:build`、型検査、ドキュメント／OpenAPI 検査等）が `pnpm verify` および GitHub Actions CI に組み込まれているか
- 前提整備が不要な場合は Step 0 を省略してよい（MAY）。

### 2. リスク・競合度に基づくトリアージと PR トポロジ設計

対象タスクをリスクと依存関係で分類し、「並列 PR」と「2〜4 本の小スタック」へ割り振ります。

#### 標準トリアージ順序（依存関係アップデートの場合）

1. **Step 1 — 重複・包含 PR の整理**: より新しいバージョンの PR に包含される古い PR へ理由コメント（例: `#<上位PR番号> と重複のためクローズ`）を残して先にクローズする。
2. **Step 2 — 間接依存のみの更新**: `pnpm-lock.yaml` のみの変更。PR コメントまたはコミットに「間接依存の更新のため CI 通過確認のみ実施」と明記する。
3. **Step 3 — 競合なしの直接依存更新**: パッチ・マイナー更新等。ペアでバージョンを揃えるべき関連パッケージ（例: `playwright` と `@playwright/test`）は同一 PR 内で揃える。
4. **Step 4 — 競合あり・メジャー更新**: 既存 Dependabot PR はまず `@dependabot rebase` を試み、ディレクトリ構成変更等で自動リベース不能な場合は最新ベース上で対象バージョンを `package.json` に再適用し `pnpm install --no-frozen-lockfile` で lockfile を再生成する。
5. **Step 5 — 基盤ランタイム・Docker・バージョン記載の統一**: Node.js（`.node-version`, `package.json` の `engines.node`）・`Dockerfile` / `Dockerfile.dev`・ドキュメント記載を最後に統一する。ハードコードされたバージョン文字列で `.node-version` や `package.json` 参照へ置き換えられる箇所は合わせて整理し、次回以降の修正漏れを根絶する。

**Constraints:**

- **並列 PR と小スタックの選択（MUST）**:
  - 互いにコードや `pnpm-lock.yaml` 上の前後依存がない変更は、Step 0 マージ後（または `main` 直結）に **並列 PR** として扱うこと。
  - 前後依存がある変更（未マージの Step 0 の上に積む場合や、`pnpm-lock.yaml` が連続競合する更新群、段階的リファクタリング）は、[`.agent/skills/stacked-pr/SKILL.md`](../stacked-pr/SKILL.md) に従い **2〜4 本程度の小スタック** に分割して `gh-stack-helper.sh` で管理すること。
  - 単体 PR または小スタックの最下層 PR が別の未マージ PR／スタックを前提とする場合は、PR 説明文の先頭に `Depends on #<PR番号>` を明記すること（MUST）。
- スコープ境界として、一括対応の作業中に日次 Dependabot 等で新規オープンされた PR は原則スコープ外とし、ゴールを勝手に広げないこと（SHOULD）。

### 3. リリースノート調査と「振る舞い不変」の検証

直接依存・ランタイム更新では変更点を調査し、既存の自動テスト群によってアプリケーションの振る舞いが変わっていないことを確認します。

**Constraints:**

- 直接依存・Docker・ランタイムの更新（Step 3〜5）では、必ず公式リリースノート／Changelog で **破壊的変更（Breaking Changes）** と **追加・改善機能** を確認し、該当 API・設定を当リポジトリが使用しているかコード検索で特定すること（MUST）。
- **破壊的変更への対応基準（MUST）**:
  - アプリケーションの外部仕様を変えない技術的追従（型定義追従、設定キー移行、フックのフォールバック対応等）は **そのアップデート PR 内で修正して完結** させること。
  - **アプリの仕様判断を伴う破壊的変更** がある場合は、独断で修正せず作業を一時停止し、ユーザーへ以下を含む **最大 3 案** を提示して判断を仰ぐこと：
    1. どのような破壊的変更か
    2. 考えられる対応案と、それぞれがアプリの振る舞いに与える影響
    3. 各案のメリット・デメリット
- 各 PR では [完了前検証ゲート SOP (`.agent/skills/verification-gate/SKILL.md`)](../verification-gate/SKILL.md) に従い `pnpm verify`（先頭で `pnpm clean` が自動実行される）を通過させ、既存テストによって振る舞い不変を実証すること（MUST）。

### 4. 「アップデート」と「恩恵の活用（コード量削減・改善）」の分離

アップデート PR の責務を「安全な更新」に限定しつつ、アップデートによって得られる恩恵を取りこぼさずバックログ化（または次フェーズで実装）します。

**Why:** バージョン更新と同じ PR に新機能導入やリファクタリングを混ぜると、差分が肥大化してレビューしづらくなり、不具合発生時に「アップデートのせい」か「書き換えのせい」か切り分けられなくなります。

**Constraints:**

- バージョン更新 PR の中に、破壊的変更対応以外の機能改善・リファクタリングを同梱してはならない（MUST NOT）。
- リリースノートで確認した新機能（`devDependencies` の Linter・フォーマッタ・テストランナー機能を含む）のうち、当リポジトリで実質的な恩恵が見込めるものは、`XXXのXXX機能の対応検討をする` 形式のタイトルで **別 Issue を起票** すること（SHOULD）。特に以下の観点を優先的に評価する：
  - **コード量・保守対象削減**: これまで自前スクリプト・カスタムプラグイン・ワークアラウンド・冗長設定で補っていた処理を公式機能へ置き換え、コードやテストをスリム化できるか
  - **バンドル／イメージ軽量化・高速化**: フォント・アセット・コンテナサイズや CI 実行時間を削減できるか
  - **品質・診断性の向上**: 新しい静的検査や失敗レポート機能で運用負荷を下げられるか
- 当リポジトリの構成上メリットが薄い新機能について、形式的なノイズ Issue を乱発してはならない（MUST NOT）。
- **起票した改善・スリム化 Issue を実装する場合**:
  - 既存の振る舞い・検査網羅性をテストで担保した上で、公式機能への置き換えと不要になった独自コード／設定の削除を小さな PR（複数ステップなら 2〜4 本の小スタック）で段階的に進めること（SHOULD）。

### 5. レビュー・マージ引き渡しと親 Issue の完了更新

すべての PR を `pnpm verify` ＋ GitHub Actions CI 全通過の状態に仕上げ、人間レビューへ引き渡します。

**Constraints:**

- 各 PR の GitHub Actions 必須チェック（`Webapp check` / `Browser tests` / `Document check` / `Docker build`）がすべて通過し、`mergeStateStatus` がクリーンであることを確認すること（MUST）。
- ユーザーからの明示指示がない限り AI 自身で PR をマージせず、**マージ順序（スタックは下から順に Create a merge commit）**・**クローズした重複 PR**・**起票したフォローアップ Issue 一覧** をまとめて報告すること（MUST）。
- 全対象 PR のマージ完了後、親 Issue がある場合はチェックボックス更新と対応結果サマリーコメントの追記を行ってからクローズすること（SHOULD）。

## Examples

### フォローアップ Issue 起票例（コード削減・軽量化の恩恵回収）

- `oxlintの組み込みルール追加機能の対応検討をする`（カスタム AST プラグインと専用テストを公式組み込みルールへ置換して削除）
- `satoriのWOFF2フォント対応機能の対応検討をする`（同梱 TTF フォントを WOFF2 化してコンテナイメージを軽量化）
- `playwrightのonlyFailuresレポートおよびfailuresレポーター機能の対応検討をする`（CI レポートの視認性改善と独自サマリー処理の役割整理）
