# ADR-0005: 3 ストア対応 EPUB 3 固定レイアウト（写真集）アーキテクチャおよび `html-to-epub` パッチ運用方針

- **ステータス**: Accepted
- **日付**: 2026-12-13
- **関連 Issue**: [#185](https://github.com/1021ky/instagram-feed-epublisher/issues/185) / [#97](https://github.com/1021ky/instagram-feed-epublisher/issues/97)
- **関連 ADR**: [ADR-0003](0003-chapter-title-template-and-epub-tsx-rendering.md)

## 1. 背景 (Context)

従来の EPUB 生成出力はリフロー型 EPUB として実装されていたが、Instagram の投稿は写真（画像）が主役であるため、リフロー型の仕様（`max-height: 90vh`・`object-fit: contain`・自動流し込み）では以下の課題が生じていた。

1. **写真集としての表現限界**: 画面サイズや文字サイズ設定によりタイトル・写真・キャプションの分断位置が端末ごとに不安定となり、PC・タブレットで見開き「左: 写真 / 右: キャプション」を構成できない。
2. **Amazon KDP / Apple Books / Google Play Books の 3 ストア基準との乖離**:
   - リフロー型ガイドラインでは `vh` 単位や `body` フォント固定が非推奨であり、一方で画像主体の書籍には固定レイアウト（特に KDP の「ポップアップなしの固定レイアウト本」）が適している。
   - 従来の表紙画像 `1200×1600`（1.33:1）は、KDP 推奨 `1600×2560`（1.6:1）および Apple Books の短辺最小要件（1400px 以上）を下回っていた。
   - `@lesjoursfr/html-to-epub@6.2.3` はリフロー型前提であり、`rendition:*`・`<meta name="viewport">`・`<itemref properties="page-spread-*">`・`customHtmlContentTemplatePath`・`font/ttf` MIME 判定・0 埋め `dc:date` が不足していた。

本 ADR では、**Apple Books / Google Play Books / Amazon KDP の 3 ストアでの出版・閲覧互換性を最優先**とし、EPUB 3 固定レイアウト（ポップアップなし）への移行と関連する技術選定を記録する。

---

## 2. 検討した選択肢 (Options Considered)

### 2.1 EPUB レイアウト形式

| 案                                                           | 概要                                                                     | メリット                                                                                                | デメリット                                                                                                |
| :----------------------------------------------------------- | :----------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------- |
| **案 1: リフロー型 CSS 改善のみ**                            | リフロー型を維持し、KDP リフロー型ガイドラインに沿って `vh` 除去等を行う | Send to Kindle や E-Ink 端末でも互換性が高い                                                            | 写真集としての見開き構成（左: 写真 / 右: キャプション）やページ区切りを保証できない                       |
| **案 2: 写真ページのみ固定＋キャプションはリフロー混在**     | ページ単位で `pre-paginated` と `reflowable` を混在させる                | 長文キャプションの自動分割が不要                                                                        | KDP パブリッシング・ガイドラインで部分固定レイアウトは非サポートであり、3 ストア要件を満たせない          |
| **案 3: 全ページ固定レイアウト（ポップアップなし）（採用）** | 全ページを `1200×1920`（1.6:1）の `pre-paginated` で統一し長文は自動分割 | Apple Books / Google Play Books / KDP 全対応。見開き写真集体験・ライブテキスト選択/検索・欠損ゼロを両立 | フォント埋め込み（TTF）と長文キャプション自動ページ分割、および `html-to-epub` へのパッチ拡張が必要になる |

### 2.2 EPUB 生成ライブラリの扱い

| 案                                                                | 概要                                                                                 | メリット                                                                  | デメリット                                                    |
| :---------------------------------------------------------------- | :----------------------------------------------------------------------------------- | :------------------------------------------------------------------------ | :------------------------------------------------------------ |
| **案 1: `@lesjoursfr/html-to-epub` を廃止し自前パッケージャー化** | `archiver` 等でコンテナ・OPF・NCX・NAV・メディア同梱をすべて自前実装する             | 制約ゼロで完全制御できる                                                  | 既存の安定した ZIP/画像/XHTML パイプライン保守コストが増大    |
| **案 2: `pnpm patch` で標準 EPUB 3 拡張＋Upstream PR（採用）**    | W3C EPUB 3 標準機能を後方互換パッチで追加し、KDP 固有メタデータはアプリ側 EJS へ分離 | 既存資産を活かし最小差分で導入でき、Upstream 取り込み後はパッチ撤去が可能 | Upstream 取り込みまで `patches/` と `Dockerfile` の同期が必要 |

### 2.3 埋め込みフォント形式と容量対策

| 案                                                    | 概要                                                        | メリット                                                             | デメリット                                                             |
| :---------------------------------------------------- | :---------------------------------------------------------- | :------------------------------------------------------------------- | :--------------------------------------------------------------------- |
| **案 1: WOFF2 サブセット埋め込み**                    | `subset-font` で最小の WOFF2 を生成して同梱する             | 容量が最小になる                                                     | KDP の変換エンジンで WOFF/WOFF2 が無視・破棄される                     |
| **案 2: 元 TTF（各 5.1MB）をそのまま埋め込む**        | `public/fonts/NotoSansJP-*.ttf` を無加工で同梱する          | 追加依存ゼロ                                                         | 毎回の EPUB が +10.2MB 肥大化し、Cloud Run 32MB 上限・表示速度に悪影響 |
| **案 3: 動的サブセット TTF（`subset-font`）（採用）** | 収録テキスト＋安全基本文字集合から動的サブセット TTF を生成 | KDP / Apple Books / Google Play Books 全対応かつ数百 KB 以下へ軽量化 | `subset-font`（HarfBuzz WASM）依存と失敗時フォールバックが必要         |

表紙画像とキャプション幅計測に使う原本フォントは WOFF2 とし、実行コンテナにフルサイズ TTF を同梱しない。EPUB 内のフォントは上記の互換性を維持するため TTF のままとし、WOFF2 原本から本文文字のサブセットを生成する。サブセット生成失敗時は全グリフ TTF へ変換し、フォント形式の互換性と生成継続性を保つ。

---

## 3. 決定 (Decision)

1. **全ページ EPUB 3 固定レイアウト（KDP「ポップアップなしの固定レイアウト本」）を採用する。**
   - 基準キャンバスは表紙 `1600×2560`（1.6:1、白・アイボリー背景テーマに 4px 淡灰色枠線付与）・本文 `1200×1920`（1.6:1 統一）とする。
   - OPF に EPUB 3 標準（`rendition:layout=pre-paginated`、`rendition:orientation=auto`、`rendition:spread=landscape`、`page-progression-direction="ltr"`）と KDP 必須（`fixed-layout=true`、`original-resolution=1200x1920`、`orientation-lock=none`）を併記し、`book-type` / `RegionMagnification` は出力しない。
   - 全 XHTML（表紙・本文・ナビゲーション）に `<meta charset="UTF-8" />` と `<meta name="viewport" content="width=1200, height=1920" />` を出力する。
2. **写真ページとキャプションページを分離し、長文キャプションを自動ページ分割する。**
   - 各投稿の先頭写真ページを `page-spread-left`・目次掲載（`excludeFromToc: false`）とし、以降の写真ページおよびキャプションページは `excludeFromToc: true` で交互に見開き属性を割り当てる（単一写真投稿では見開き「左: 写真 / 右: タイトル＋キャプション＋リンク」、スマホ単ページでは「写真 → キャプション」の順で閲覧でき、明示的白紙ページも挟まない）。
   - `caption-paginator.ts` により `fontkit`（実フォントの `advanceWidth` 計測・将来の WOFF2 化にも対応）と `linebreak`（Unicode UAX #14 行分割）および `Intl.Segmenter`（書記素クラスタ安全分割）を組み合わせて安全マージン付き自動ページ分割を行い、最大 2,200 文字の長文や結合絵文字でも欠損・オーバーフローを起こさない。
   - 空キャプション時は空の `<p class="caption">` を出力しない。画像には投稿タイトルと枚数を用いた意味のある `alt` 属性を付与する。
3. **ナビゲーション目次（`toc.xhtml`）は `<manifest>` の `properties="nav"` のみに置き、`<spine>` から除外（`hideToC: true`）する。**
   - 200 件規模の投稿でも固定レイアウトの単一目次ページが溢れる問題を防ぎつつ、3 ストアすべての目次メニューへ 1 ポスト 1 項目で正確に反映する（`toc.ncx` との `urn:uuid:` 一致・1 始まり `playOrder` も整合）。
4. **`@lesjoursfr/html-to-epub@6.2.3` へ W3C EPUB 3 標準対応の `pnpm patch` を適用し、Upstream Issue / PR で還元を目指す。**
   - KDP 固有メタデータ・日本語ランドマークは `book_layout/templates/` 配下のカスタム EJS テンプレートへ分離し、パッチ本体は純粋な EPUB 3 標準仕様（`rendition`, `viewport`, `properties`, `pageProgressionDirection`, `customHtmlContentTemplatePath`, `font/*` MIME 判定, ISO-8601 日付 0 埋め）に限定する。
5. **埋め込みフォントは WOFF2 原本から `subset-font` で生成する動的サブセット TTF、本文画像は長辺上限 `1600px` / JPEG 品質 `85` / sRGB へ更新する。**
   - Satori 表紙と `fontkit` のキャプション幅計測は WOFF2 を読み込み、EPUB生成時の TTF サブセットに失敗した場合は全グリフ TTF を生成する。フォールバック変換も失敗した場合は EPUB 生成をエラーとして扱う。
   - 表紙には Satori の `lang="ja-JP"` を指定し、再利用可能なフォント設定と明示的な `box-sizing` で日本語描画と既存寸法を保つ。
   - 完了モーダル（`ExportModal.tsx`）は EPUB のダウンロード提供に徹し、各ストア固有の閲覧・アップロード・出版入稿手順のガイドは保持しない（各ストアの公式案内に委ねる）。

---

## 4. 影響・トレードオフ (Consequences)

- **Send to Kindle（個人文書送信）の非対象化とストア手順案内の非提供**: Send to Kindle 個人文書パイプラインは固定レイアウト EPUB の変換が不安定なためサポート対象外とする。また、3 ストア（Apple Books / Google Play Books / Amazon KDP）に出せるフォーマット出力は目指す一方、各ストアでの閲覧・アップロード・入稿手順は各ストア側の責務とし、保守負担を抑えるためアプリ UI 上では保持しない。
- **ビルド・コンテナ構成の追加管理**: `pnpm-workspace.yaml` および `patches/@lesjoursfr__html-to-epub@6.2.3.patch` をリポジトリ管理し、`Dockerfile` の `deps` ステージで両ファイルをコピーする。また `next.config.mjs` の `serverExternalPackages` に `subset-font`・`fontkit`・`linebreak` を追加した。
- **ページファイル命名規則の変更**: 1 ページ = 1 XHTML 化に伴い、EPUB 内の章ファイル名は `<postId>-photo-<N>.xhtml` および `<postId>-caption-<M>.xhtml` となる。
