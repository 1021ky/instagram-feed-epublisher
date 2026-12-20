/**
 * @file プライバシーポリシー・利用規約・データ削除手順などの法的情報ページで共有するレイアウト、セクション見出し、問い合わせ窓口を描画する。
 */
import Link from "next/link";
import { ArrowLeft, Clock, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { CONTACT_FORM_URL } from "@/lib/legal";

/**
 * {@link LegalPage} の Props。`updatedAt` は表示用文字列としてそのまま描画し、日付の解釈・整形は行わない。
 * 英語版ページ等では `backLabel` / `categoryLabel` / `updatedAtPrefix` を上書きして日本語の既定文言を差し替える。
 */
type LegalPageProps = {
  backHref?: string;
  backLabel?: string;
  categoryLabel?: string;
  children: ReactNode;
  description: string;
  title: string;
  updatedAt: string;
  updatedAtPrefix?: string;
};

/**
 * {@link LegalSection} の Props。`title` は章番号を含めた完成形の見出し文字列を渡す。
 */
type LegalSectionProps = {
  children: ReactNode;
  title: string;
};

/**
 * 法的情報ページ共通のページ全体レイアウト（`main` / 戻るリンク / `h1` 見出し / 最終更新日）。
 * `children` には {@link LegalSection} を並べる前提で、各セクション間に区切り線を入れる。
 */
export function LegalPage({
  backHref = "/",
  backLabel = "トップページへ戻る",
  categoryLabel = "公式規約・ポリシー",
  children,
  description,
  title,
  updatedAt,
  updatedAtPrefix = "最終更新日: ",
}: LegalPageProps) {
  return (
    <main className="max-w-4xl mx-auto px-4 py-8 sm:py-12">
      <div className="mb-6">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 bg-white/80 transition cursor-pointer min-h-[36px] shadow-2xs"
          aria-label={backLabel}
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>{backLabel}</span>
        </Link>
      </div>

      <article className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-xs p-6 sm:p-10 md:p-12">
        <header className="border-b border-slate-200/80 pb-6 sm:pb-8 mb-8 sm:mb-10">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
            {categoryLabel}
          </span>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-tight mt-3 mb-2.5">
            {title}
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm leading-relaxed max-w-2xl m-0">
            {description}
          </p>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-4 font-medium">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {updatedAtPrefix}
              {updatedAt}
            </span>
          </div>
        </header>

        <div className="space-y-8 divide-y divide-slate-100">{children}</div>
      </article>
    </main>
  );
}

/**
 * 法的情報ページ内の 1 章を `h2` 見出し付き `section` として描画する。
 * 本文内の `ul` / `ol` / `a` には子孫セレクタで箇条書き・リンク装飾を一括適用するため、呼び出し側で個別クラスを付ける必要はない。
 */
export function LegalSection({ children, title }: LegalSectionProps) {
  return (
    <section className="pt-8 first:pt-0 space-y-3">
      <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2 m-0">
        <span
          className="w-1.5 h-4 bg-slate-900 rounded-full inline-block shrink-0"
          aria-hidden="true"
        />
        <span>{title}</span>
      </h2>
      <div className="text-slate-600 text-xs sm:text-sm leading-relaxed space-y-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-2 [&_li]:leading-relaxed [&_:where(a)]:text-slate-900 [&_:where(a)]:underline [&_:where(a)]:font-medium hover:[&_:where(a)]:text-slate-700">
        {children}
      </div>
    </section>
  );
}

/**
 * 問い合わせフォーム（`CONTACT_FORM_URL`）を別タブで開く導線ボックス。
 * 各文言は日本語の既定値を持ち、`note` は指定時のみ注意書きとして強調表示する。
 */
export function LegalContactBox({
  buttonLabel = "お問い合わせ窓口を開く",
  description = "Google フォームよりお気軽にご連絡ください。通常3営業日以内に返信いたします。",
  note,
  title = "FeedsToBook お問い合わせ窓口",
}: {
  buttonLabel?: string;
  description?: string;
  note?: string;
  title?: string;
}) {
  return (
    <div className="mt-4 p-5 sm:p-6 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1">
        <strong className="block text-slate-900 font-semibold text-sm sm:text-base">{title}</strong>
        <p className="text-xs sm:text-sm text-slate-500 m-0 leading-normal">{description}</p>
        {note && <p className="text-xs text-amber-700 m-0 font-medium">{note}</p>}
      </div>
      <a
        href={CONTACT_FORM_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold !text-white !no-underline hover:!text-white bg-blue-600 hover:bg-blue-700 transition shadow-2xs whitespace-nowrap self-start sm:self-center"
      >
        <span className="!text-white">{buttonLabel}</span>
        <ExternalLink className="w-3.5 h-3.5 text-white shrink-0" aria-hidden="true" />
      </a>
    </div>
  );
}
