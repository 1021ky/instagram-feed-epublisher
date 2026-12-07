---
name: stacked-pr
description: >-
  Standard Operating Procedure (Agent-SOP) and gh-stack helper automation for splitting
  multi-part work into small, reviewable Stacked PRs, linking existing PRs into a GitHub
  Stack, recording cross-PR dependencies, and resolving out-of-date (BEHIND) branches via
  cascading rebase. Activate this skill whenever a feature, refactor, or dependency update
  spans multiple dependent layers, whenever you want to keep progressing without blocking
  on human PR review, or whenever managing, syncing, or rebasing stacked pull requests.
---

# Stacked PR 作成・同期・運用 SOP

## Overview

人間のレビュー待ちによる作業停止を防ぎつつ、1 本あたりの差分を小さく保ってレビュー負荷とデグレリスクを下げるための **Stacked PR（積み上げ型 PR）運用手順** を定義します。

本スキルは GitHub 公式 CLI 拡張 [`github/gh-stack`](https://github.com/github/gh-stack) を前提とし、非対話実行・PR 本文メタデータ整備（`Depends on #<PR>` / `Refs #<Issue>`）・下位 PR マージ後や `main` 更新時の連鎖リベース＆一括 push（`out-of-date` 解消）を自動化する同梱スクリプト [`.agent/skills/stacked-pr/scripts/gh-stack-helper.sh`](scripts/gh-stack-helper.sh) とセットで運用します。

## Parameters

- **trunk_branch** (optional, default: `"main"`): スタックの最下層が向くベースブランチ。
- **max_stack_depth** (optional, default: `4`): 1 スタックあたりの推奨最大 PR 数（目安 2〜4 本）。
- **external_depends_on** (optional): このスタック（または単体 PR）が論理的に前提とする別スタック／先行 PR 番号。
- **issue_number** (optional): 関連付ける親 Issue 番号（`Refs #<issue_number>`）。
- **merge_actor** (optional, default: `"human"`): マージ実施者。原則として人間（リポジトリオーナー）が下から順に **Create a merge commit** でマージする。

## Steps

### 1. スタック分割と並列 PR のトポロジ設計

作業を始める前に各 PR の明確なゴールを定め、「本当に積み上げるべき変更」と「並列に出せる変更」を切り分けます。

**Why:** 本リポジトリの `main` ルールセットは `strict_required_status_checks_policy: true`（ベースブランチの最新コミット追従必須）を有効化しています。無関係な変更まで 1 本の長大なスタックに直列化すると、途中マージや `main` 更新のたびに全後続 PR が `out-of-date`（`BEHIND`）連鎖を起こします。

**Constraints:**

- 各レイヤー（1 PR）は「単一の論理的関心事」かつ「単独でビルド・全テスト（`pnpm verify`）が通る単位」として着手前にゴールを明確化すること（MUST）。コードを書いてから事後的に分割してはならない（MUST NOT）。
- **並列 PR と小スタックの使い分け（MUST）**:
  - 互いにコード・型・ビルド設定・`pnpm-lock.yaml` 上の前後依存を持たない独立した変更は、スタックに混ぜず `main` 直結（または前提 PR マージ後）の **並列 PR** として出すこと。
  - 前後依存がある変更のみを **2〜4 本程度の小スタック** にまとめること（基盤・型・前提設定を下層、それを利用するロジック・UI を上層に配置する）。
- **別スタック・別 PR への依存明記（MUST）**:
  - 小スタックの最下層 PR（または単体 PR）が、まだマージされていない別の PR や別スタックを前提としている場合は、PR 説明文の先頭に `Depends on #<PR番号>` を必ず明記すること（同梱スクリプトの `--depends-on <PR番号>` で自動付与可能）。

### 2. 環境セットアップと非対話ルール

`github/gh-stack` 拡張と Git 設定を整え、AI エージェントが TUI 待機でハングしない方法で操作します。

```bash
bash .agent/skills/stacked-pr/scripts/gh-stack-helper.sh ensure
```

**Why:** 素の `gh stack view` / `gh stack submit` / `gh stack init` / `gh stack modify` / `gh stack switch` は PTY 環境下でフルスクリーン TUI やプロンプトを開いて永久待機します。また、GitHub Native Stack に所属する PR に対して `gh pr edit <N> --base <branch>` を実行すると、ベースが変更なしであっても GraphQL エラー（`Cannot change the base branch because the pull request is part of a stack`）で失敗します。

**Constraints:**

- スタック操作を開始する前に `gh-stack-helper.sh ensure`（または各サブコマンド内蔵の自動プリフライト）で `github/gh-stack` 導入・`rerere.enabled=true`・`remote.pushDefault=origin`・ワイルドカード fetch refspec（`+refs/heads/*:refs/remotes/origin/*`）を有効化すること（MUST）。
- 対話専用コマンド（素の `gh stack view`, `gh stack submit`, `gh stack init`, `gh stack add`, `gh stack switch`, `gh stack modify`）を直接実行してはならない（MUST NOT）。必ず `gh-stack-helper.sh` 経由、または明示的な非対話フラグ（`--json`, `--auto` 等）付きで実行すること（MUST）。
- スタック所属 PR のタイトルや本文を更新する際、`gh pr edit` に `--base`（`-B`）オプションを渡してはならない（MUST NOT）。

### 3. 各層ごとのビルド・検証・1 本ずつの積み上げ（新規作成／既存 PR 連結）

1 層ごとに実装・検証・コミット・PR 反映を完結させてから次の層へ進みます。

#### A. 新規ブランチを 1 層ずつ積む標準ループ

```bash
# 1. 最下層ブランチの作成（main ベース）
bash .agent/skills/stacked-pr/scripts/gh-stack-helper.sh init feat/layer-1 --base main

# 2. 層 1 の実装 -> コミット -> push & PR 作成（pre-push フックで pnpm verify が自動実行される）
git add <files>
git commit -m "feat: ..."
bash .agent/skills/stacked-pr/scripts/gh-stack-helper.sh submit \
  --open \
  --title "feat: ..." \
  --issue 123 \
  --depends-on 100   # 別 PR / 別スタックに依存する場合のみ指定

# 3. 次の層を追加して同様に実装・コミット・submit（Depends on #<親PR> は自動付与される）
bash .agent/skills/stacked-pr/scripts/gh-stack-helper.sh add feat/layer-2
```

#### B. 既存の複数ブランチまたは Dependabot PR をスタック連結する場合

```bash
# 下層から上層の順（bottom -> top）でブランチ名または PR 番号を指定する
bash .agent/skills/stacked-pr/scripts/gh-stack-helper.sh link 201 202 203 \
  --base main \
  --open \
  --issue 192
```

**Constraints:**

- 各層を積む際は「1 層実装 → 検証通過 → コミット → `submit`」の順で 1 本ずつ着実に進めること（MUST）。なお、`git push`（`submit` / `link` / `sync` 内部の push を含む）時には `.husky/pre-push` により `pnpm verify`（先頭の `pnpm clean` 含む）が自動実行されるため、`--no-verify` でバイパスしてはならない（MUST NOT）。
- すでに積んだ**下層レイヤーに修正が必要になった場合**は、最上層ブランチに下層の修正を混ぜてコミットしてはならない（MUST NOT）。必ず対象の層へチェックアウト（`gh stack checkout <branch>`）して修正・コミットし、`gh stack rebase --upstack` で上層へ伝播させた上で `gh stack top` に戻り、`submit`（または `sync`）で反映すること（MUST）。

### 4. 下位 PR マージ後・`main` 更新時の連鎖リベースと `out-of-date` 解消

下位 PR がマージされた後や `main` が進んだ際に発生しがちな `This stack is out-of-date with its base branch`（`mergeStateStatus: BEHIND`）を一括解消します。

```bash
bash .agent/skills/stacked-pr/scripts/gh-stack-helper.sh sync --prune
```

**Why:** リポジトリ設定 `Automatically delete head branches`（`delete_branch_on_merge = true`）により親 PR マージ時に子 PR のベースは自動で `main` へ付け替わりますが、ブランチ内のコミット履歴自体は自動リベースされないため、`strict_required_status_checks_policy: true` 下では `BEHIND` 判定になることがあります。また `gh stack sync` 単体は `trunk` が動いたときしかリベースしないため、同梱スクリプトの `sync` は残存する `BEHIND` / `needsRebase` を検知して `gh stack rebase` ＋ `gh stack push` まで自動完遂します。

**Constraints:**

- 下位 PR のマージ報告を受けた際、または GitHub 上で `out-of-date` / `BEHIND` が表示された際は、`gh-stack-helper.sh sync --prune`（ローカル未追跡時は `gh-stack-helper.sh sync <PR番号> --prune`）を実行して全生存レイヤーを最新化すること（MUST）。
- リベース競合（終了コード `3`）が発生した場合は、スクリプトの案内に従い競合ファイルを解消して `git add <files>` → `gh stack rebase --continue` を実行し、再度 `gh-stack-helper.sh sync` を通すこと（MUST）。

### 5. CI 全通過確認と人間レビュー・マージ引き渡し

すべての層の CI とマージ可能状態を確認し、人間が迷わず下からマージできる形で報告します。

```bash
bash .agent/skills/stacked-pr/scripts/gh-stack-helper.sh status
```

**Constraints:**

- レビュー依頼前に `gh-stack-helper.sh status`（または `gh pr checks <PR番号>`）を実行し、各 PR の必須 CI チェック（`Webapp check` / `Browser tests` / `Document check` / `Docker build`）が通過し、コンフリクトや `BEHIND` がないことを確認すること（MUST）。
- ユーザーから明示的な指示がない限り、AI エージェント自身で PR をマージしてはならない（MUST NOT）。
- 完了・レビュー依頼時には、**下層（親）から上層（子）へのマージ順** と **Create a merge commit** 方式（Squash マージは子ブランチに旧コミットとのコンフリクトを生むため避ける）を明示して報告すること（MUST）。

## Examples

### レビュー依頼時のスタック報告テンプレート

```markdown
### Stacked PR レビュー・マージ順（下から順に Create a merge commit）

1. **#201** `feat: add foo schema`（base: `main` / CI: PASS / status: CLEAN）
2. **#202** `feat: implement foo service`（base: `feat/foo-schema`, Depends on #201 / CI: PASS / status: CLEAN）
3. **#203** `feat: connect foo UI`（base: `feat/foo-service`, Depends on #202 / CI: PASS / status: CLEAN）
```
