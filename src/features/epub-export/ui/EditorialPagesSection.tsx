/**
 * @file Step 3 の `<details>` 折りたたみ内に「まえがき・あとがき」および「著者紹介」`<fieldset>` グループを配置し、
 * 書記素文字数カウンターと即時バリデーションを提供する。
 */
"use client";

import { FieldErrorMessage, FormInput } from "@/components/atoms";
import {
  countEditorialGraphemes,
  EDITORIAL_TEXT_MAX_LENGTH,
  validateEditorialText,
} from "@/lib/epub";
import type { EpubCustomSettings } from "@/types/ui";

/**
 * まえがき・あとがき・著者紹介セクションのプロパティ。
 */
export interface EditorialPagesSectionProps {
  /** 現在の EPUB 装丁・メタデータ設定 */
  settings: EpubCustomSettings;
  /** 設定項目の更新ハンドラ */
  onUpdate: <Key extends keyof EpubCustomSettings>(
    key: Key,
    value: EpubCustomSettings[Key],
  ) => void;
}

const PREFACE_INPUT_ID = "epub-book-preface-input";
const PREFACE_ERROR_ID = "epub-book-preface-error";
const AFTERWORD_INPUT_ID = "epub-book-afterword-input";
const AFTERWORD_ERROR_ID = "epub-book-afterword-error";
const AUTHOR_INPUT_ID = "epub-book-author-input";
const CONTACT_INPUT_ID = "epub-book-contact-input";
const INSTAGRAM_URL_INPUT_ID = "epub-book-instagram-url-input";
const AUTHOR_INTRO_INPUT_ID = "epub-book-author-intro-input";
const AUTHOR_INTRO_ERROR_ID = "epub-book-author-intro-error";

/**
 * テキストエリア用の共通クラス名を生成する。
 */
function buildTextareaClassName(isInvalid: boolean): string {
  return `w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm font-normal text-slate-900 placeholder:text-slate-400 leading-relaxed focus:outline-none focus:ring-2 transition resize-y ${
    isInvalid
      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-200"
      : "border-slate-300 focus:border-slate-900 focus:ring-slate-200"
  }`;
}

/**
 * 任意のまえがき・あとがき・著者紹介ページ設定 UI を `<details>` 折りたたみとして描画する。
 */
export function EditorialPagesSection({ settings, onUpdate }: EditorialPagesSectionProps) {
  const prefaceValue = settings.preface ?? "";
  const afterwordValue = settings.afterword ?? "";
  const authorIntroValue = settings.authorIntroduction ?? "";

  const prefaceCount = countEditorialGraphemes(prefaceValue);
  const afterwordCount = countEditorialGraphemes(afterwordValue);
  const authorIntroCount = countEditorialGraphemes(authorIntroValue);

  const prefaceError = validateEditorialText(prefaceValue, "まえがき");
  const afterwordError = validateEditorialText(afterwordValue, "あとがき");
  const authorIntroError = validateEditorialText(authorIntroValue, "著者紹介文");

  const hasAnyError = Boolean(prefaceError || afterwordError || authorIntroError);

  return (
    <details
      open={hasAnyError || undefined}
      className="rounded-2xl border border-slate-200/90 bg-slate-50/50 open:bg-white transition"
    >
      <summary className="flex items-center justify-between gap-2 px-4 py-3 min-h-[44px] text-xs font-semibold text-slate-800 cursor-pointer select-none rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2">
        <span>まえがき・あとがき・著者紹介を追加（任意）</span>
        <span className="text-[11px] font-normal text-slate-500">各最大400文字</span>
      </summary>

      <div className="px-4 pb-4 pt-2 space-y-5 border-t border-slate-200/70">
        <div className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={PREFACE_INPUT_ID}>まえがき</label>
            <span
              className={`text-[11px] font-normal tabular-nums ${
                prefaceError ? "text-rose-600 font-semibold" : "text-slate-500"
              }`}
            >
              {prefaceCount} / {EDITORIAL_TEXT_MAX_LENGTH}文字
            </span>
          </div>
          <textarea
            id={PREFACE_INPUT_ID}
            rows={4}
            placeholder="この本をまとめたきっかけや背景など（未入力時はページを作成しません）"
            value={prefaceValue}
            aria-invalid={Boolean(prefaceError) || undefined}
            aria-describedby={prefaceError ? PREFACE_ERROR_ID : undefined}
            onChange={(event) => onUpdate("preface", event.target.value)}
            className={buildTextareaClassName(Boolean(prefaceError))}
          />
          <FieldErrorMessage id={PREFACE_ERROR_ID} message={prefaceError} />
        </div>

        <div className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={AFTERWORD_INPUT_ID}>あとがき</label>
            <span
              className={`text-[11px] font-normal tabular-nums ${
                afterwordError ? "text-rose-600 font-semibold" : "text-slate-500"
              }`}
            >
              {afterwordCount} / {EDITORIAL_TEXT_MAX_LENGTH}文字
            </span>
          </div>
          <textarea
            id={AFTERWORD_INPUT_ID}
            rows={4}
            placeholder="読み終えた読者へのひとことや振り返りなど（未入力時はページを作成しません）"
            value={afterwordValue}
            aria-invalid={Boolean(afterwordError) || undefined}
            aria-describedby={afterwordError ? AFTERWORD_ERROR_ID : undefined}
            onChange={(event) => onUpdate("afterword", event.target.value)}
            className={buildTextareaClassName(Boolean(afterwordError))}
          />
          <FieldErrorMessage id={AFTERWORD_ERROR_ID} message={afterwordError} />
        </div>

        <fieldset className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4 min-w-0 m-0">
          <legend className="px-1.5 text-xs font-bold text-slate-800">著者紹介</legend>
          <p className="text-[11px] font-normal text-slate-500 -mt-2">
            著者紹介文を入力した場合のみ、巻末に著者紹介ページ（Instagram
            プロフィールアイコン付き）を追加します。
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
              <label htmlFor={AUTHOR_INPUT_ID}>著者名</label>
              <FormInput
                id={AUTHOR_INPUT_ID}
                type="text"
                placeholder="@your_account"
                value={settings.author}
                onChange={(event) => onUpdate("author", event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
              <label htmlFor={CONTACT_INPUT_ID}>連絡先（メールなど）</label>
              <FormInput
                id={CONTACT_INPUT_ID}
                type="text"
                placeholder="you@example.com"
                value={settings.contact ?? ""}
                onChange={(event) => onUpdate("contact", event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700 sm:col-span-2">
              <label htmlFor={INSTAGRAM_URL_INPUT_ID}>Instagram URL</label>
              <FormInput
                id={INSTAGRAM_URL_INPUT_ID}
                type="url"
                placeholder="https://instagram.com/your_account"
                value={settings.instagramUrl ?? ""}
                onChange={(event) => onUpdate("instagramUrl", event.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={AUTHOR_INTRO_INPUT_ID}>著者紹介文</label>
              <span
                className={`text-[11px] font-normal tabular-nums ${
                  authorIntroError ? "text-rose-600 font-semibold" : "text-slate-500"
                }`}
              >
                {authorIntroCount} / {EDITORIAL_TEXT_MAX_LENGTH}文字
              </span>
            </div>
            <textarea
              id={AUTHOR_INTRO_INPUT_ID}
              rows={4}
              placeholder="簡単な自己紹介や発信内容など（未入力時は著者紹介ページを作成しません）"
              value={authorIntroValue}
              aria-invalid={Boolean(authorIntroError) || undefined}
              aria-describedby={authorIntroError ? AUTHOR_INTRO_ERROR_ID : undefined}
              onChange={(event) => onUpdate("authorIntroduction", event.target.value)}
              className={buildTextareaClassName(Boolean(authorIntroError))}
            />
            <FieldErrorMessage id={AUTHOR_INTRO_ERROR_ID} message={authorIntroError} />
          </div>
        </fieldset>
      </div>
    </details>
  );
}
