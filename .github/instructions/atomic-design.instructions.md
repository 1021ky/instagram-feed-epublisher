---
description: "Feature-First × アトミックデザイン（FSDハイブリッド）に基づくUIコンポーネント作成・改修規約およびAgent-SOP遵守ルール"
applyTo:
  [
    "webapp/src/components/**/*.tsx",
    "webapp/src/components/**/*.ts",
    "webapp/src/features/**/*.tsx",
    "webapp/src/features/**/*.ts",
  ]
---

# UIコンポーネント実装・設計規約（AIエージェント向け指示）

`webapp/src/components/` および `webapp/src/features/` 配下のフロントエンド UI コンポーネントを作成または変更する際は、以下のルールを**必ず（MUST）**遵守してください。

## 1. Agent-SOP スキルの必須参照

UI コンポーネントの実装・修正・リファクタリングに着手する前に、必ず [`.agent/skills/atomic-design-components/SKILL.md`](../../.agent/skills/atomic-design-components/SKILL.md) を読み、定義された手順と配置判断フローに従うこと。

## 2. Feature-First × アトミックデザインの責務分離

Next.js App Router（`webapp/app/` = Pages）を前提とし、**汎用UI（`src/components/`）** と **機能ドメインUI（`src/features/<domain>/`）** を明確に分離します。

1. **Atoms (`webapp/src/components/atoms/`)**:
   - 最小単位の汎用 UI 要素（`FilterChip`, `InlineLoadingStatus`, `SelectionCheckbox` 等）。
   - ドメイン知識・ビジネスモデル（`FeedPostItem` 等）に依存してはならない。プリミティブ型のみを受け取る。
   - インタラクティブ要素は 44px（`min-h-[44px]`）以上のタップ領域を確保する。
2. **Molecules (`webapp/src/components/molecules/`)**:
   - 複数の Atom や基本要素を組み合わせた、ドメイン非依存の汎用複合 UI パーツ（`AlertBanner`, `StatusBanner` 等）。
   - 画面全体の状態管理を抱え込まず、イベントで疎結合に保つ。
3. **Features (`webapp/src/features/<domain>/`)**:
   - 特定ドメイン（Instagram 投稿一覧・選択、EPUB 装丁など）に紐づく UI と ViewModel 変換を垂直スライスとして格納する（例: `features/feed/`）。
   - **`model/`**: 計算・変換・状態遷移・リクエスト組み立て等の本体は **React 非依存（`from "react"` なし）の純粋 `.ts`** として切り出し、カスタムフック（`use*.ts`）はそれらを React の state / effect に接続する薄いアダプターに徹する。
   - **`ui/`**: 意味単位の小さなプレゼンテーション部品（`PostThumbnail`, `PostMetaHeader`, `CarouselPhotoStrip`）と、それらを合成する `PostCard` / `PostListStep` を配置する（`ui/` 内の `useState` 等はその部品内で閉じるローカル UI 状態に限定する）。
   - **`index.ts`**: 外部（Pages 層）へ公開する Public API のみをエクスポートする。
4. **Organisms (`webapp/src/components/organisms/`)** _(段階的に `features/` へ移行中)_:
   - 既存ステップコンポーネント（`FeedFilterStep`, `EpubCustomizeStep`, `Navbar` 等）。新規のドメイン機能セクションは `features/<domain>/` へ配置する。
5. **Pages (`webapp/app/`)**:
   - ルーティング、ページ全体の状態管理・データ取得・Feature / Organism のオーケストレーション。
   - 単一の汎用 Atom / Molecule（`AlertBanner`, `InAppBrowserAlert` 等）をそのまま配置する直 import は許容する（中身のないラッパー量産を避ける）。一方で、複数の Atom / Molecule やドメイン固有の条件分岐・文言組み立てを組み合わせて UI を作り込み始めたら、該当の `features/<domain>/ui/` へ切り出す（MUST）。

## 3. バレルファイルと単体テストの義務化

- 外部公開するコンポーネント・フック・型は各層または各 Feature の `index.ts` から最小限の Public API として名前付きエクスポートする（テスト専用の内部ヘルパーはバレル公開せず、`export *` も禁止）。
- 上位層が下位層から UI や `use*` 以外の純粋関数を import している場合は、「モジュール間の橋渡しか、下位の内部詳細漏れか」を必ず点検し、内部詳細の漏れは下位側へ閉じ込める（ただし橋渡しのためだけに中身のない薄いラッパーや偽 `use*` フックを量産しない）。
- 実装ファイルの先頭には役割・振る舞いを具体的に 1 文で示す `@file` を記載し、すべての `function` / `interface` / `type` には、`export` の有無を問わず（非公開のものも含め）何を表すものかを説明する JSDoc / TSDoc を必ず記載する。一方でディレクトリ名やコードから自明な冗長コメント（`(Atom)` / `(Molecule)` 表記、`@file ... の単体テスト` 等）は書かない。
- 全コンポーネント（Atoms / Molecules / Organisms / `features/*/ui/`）およびプレゼンターの作成・更新時は、同ディレクトリに 1:1 コロケーションで `*.test.tsx` / `*.test.ts` を配置し、`it.each` を用いた網羅的な単体テスト（日本語表記）を作成する。
- 機械検証の正本と注意点:
  - **静的解析 (`pnpm lint` / 正本: `webapp/.oxlintrc.json`)**: 依存境界・公開 API・循環依存・TSDoc／JSDoc・React／Next.js 品質規約・基本的なアクセシビリティ（`jsx-a11y`）・未使用 `oxlint-disable` 検知を強制する。※Atoms で React の型を参照する場合はトップレベル `import type` を使用すること。※EPUB 組版のうち Satori 表紙レンダラー（`src/lib/epub/internal/cover-renderer.tsx`）のみ、最終的に静止 JPEG へラスタライズされるため `jsx-a11y` 対象外としている（本文 XHTML を生成する `template-renderer.tsx` は対象）。
  - **1:1 テストコロケーション (`pnpm test:small` / 正本: `webapp/scripts/ui-test-colocation.test.ts`)**: `src/components/{atoms,molecules,organisms}` および `src/features/*/ui` 配下の全実装 `.tsx` に対する同名 `*.test.tsx` の存在を検証する。
- 変更完了前に `pnpm verify`（または `pnpm test`, `pnpm lint`, `pnpm format:check`, `pnpm typecheck`）を実行してエラー 0 件を確認する。
