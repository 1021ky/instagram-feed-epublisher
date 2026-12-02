/**
 * @file Step 2 の各ページ章タイトル一括設定フォーム（入力欄・ワンタップ挿入チップ・ライブプレビュー・固定文字警告・即時エラー・デフォルト復元）を描画する。
 */
"use client";

import type * as React from "react";
import { useCallback, useId, useRef } from "react";
import { AlertTriangle, BookOpen, Plus, RotateCcw } from "lucide-react";
import {
  CHAPTER_TITLE_PLACEHOLDERS,
  CHAPTER_TITLE_TEMPLATE_MAX_LENGTH,
  DEFAULT_CHAPTER_TITLE_TEMPLATE,
  hasChapterTitlePlaceholder,
} from "@/lib/epub/chapter-title";
import { validateChapterTitleTemplate } from "@/lib/epub/epub-request.schema";

/**
 * ページタイトル一括設定フィールドコンポーネントの Props。
 */
export interface ChapterTitleFieldProps {
  /** 現在の章タイトルテンプレート文字列 */
  value: string;
  /** テンプレート文字列変更時のコールバック */
  onChange: (nextValue: string) => void;
  /** ライブプレビューとして表示する展開後の章タイトル例 */
  previewTitle: string;
  /** 入力欄へ外部からフォーカス誘導するための Ref */
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

/**
 * 入力欄のカーソル位置（または選択範囲）にプレースホルダートークンを挿入した結果を計算する。
 */
function insertTokenAtSelection(
  currentValue: string,
  token: string,
  selectionStart: number | null,
  selectionEnd: number | null,
): { nextValue: string; nextCursorPos: number } {
  const start = selectionStart ?? currentValue.length;
  const end = selectionEnd ?? start;
  const nextValue = `${currentValue.slice(0, start)}${token}${currentValue.slice(end)}`;
  return {
    nextValue,
    nextCursorPos: start + token.length,
  };
}

/**
 * バリデーションエラーおよび固定文字警告の状態に応じた入力欄スタイルクラスを返す。
 */
function resolveInputClassName(hasError: boolean, showStaticWarning: boolean): string {
  const base = "w-full pl-3.5 pr-16 py-2.5 text-sm rounded-xl outline-none transition min-h-[44px]";
  if (hasError) {
    return `${base} bg-rose-50/40 border border-rose-400 focus:bg-white focus:border-rose-500 focus:ring-2 focus:ring-rose-100`;
  }
  if (showStaticWarning) {
    return `${base} bg-amber-50/60 border border-amber-300 focus:bg-white focus:border-amber-400 focus:ring-2 focus:ring-amber-100`;
  }
  return `${base} bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-100`;
}

/**
 * Step 2 カード内で全ページ共通の章タイトル形式を一括設定するフィールドコンポーネント。
 */
export function ChapterTitleField({
  value,
  onChange,
  previewTitle,
  inputRef,
}: ChapterTitleFieldProps) {
  const inputId = useId();
  const helperId = useId();
  const errorId = useId();
  const warningId = useId();
  const localInputRef = useRef<HTMLInputElement | null>(null);

  const assignInputRef = useCallback(
    (node: HTMLInputElement | null) => {
      localInputRef.current = node;
      if (inputRef) {
        inputRef.current = node;
      }
    },
    [inputRef],
  );

  const errorMessage = validateChapterTitleTemplate(value);
  const showStaticWarning = !errorMessage && !hasChapterTitlePlaceholder(value);
  const trimmedLength = value.trim().length;
  const isDefault = value === DEFAULT_CHAPTER_TITLE_TEMPLATE;

  const describedByIds = [
    helperId,
    errorMessage ? errorId : null,
    showStaticWarning ? warningId : null,
  ]
    .filter(Boolean)
    .join(" ");

  const handleInsertPlaceholder = useCallback(
    (token: string) => {
      const input = localInputRef.current;
      const { nextValue, nextCursorPos } = insertTokenAtSelection(
        value,
        token,
        input?.selectionStart ?? null,
        input?.selectionEnd ?? null,
      );
      onChange(nextValue);

      if (input) {
        window.requestAnimationFrame(() => {
          input.focus();
          input.setSelectionRange(nextCursorPos, nextCursorPos);
        });
      }
    },
    [onChange, value],
  );

  const handleResetDefault = useCallback(() => {
    onChange(DEFAULT_CHAPTER_TITLE_TEMPLATE);
  }, [onChange]);

  return (
    <div className="pt-3 border-t border-slate-100 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label
          htmlFor={inputId}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700"
        >
          <BookOpen className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
          <span>各ページのタイトル</span>
          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/70 text-[10px] font-bold">
            必須
          </span>
        </label>

        {!isDefault && (
          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg min-h-[44px] cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>デフォルトに戻す</span>
          </button>
        )}
      </div>

      <div className="relative">
        <input
          ref={assignInputRef}
          id={inputId}
          type="text"
          required
          aria-required="true"
          aria-invalid={Boolean(errorMessage)}
          aria-describedby={describedByIds}
          placeholder={DEFAULT_CHAPTER_TITLE_TEMPLATE}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={resolveInputClassName(Boolean(errorMessage), showStaticWarning)}
        />
        <span
          className={`absolute right-3 top-1/2 -translate-y-1/2 text-[11px] tabular-nums pointer-events-none ${
            trimmedLength > CHAPTER_TITLE_TEMPLATE_MAX_LENGTH
              ? "text-rose-600 font-bold"
              : "text-slate-400 font-medium"
          }`}
          aria-label={`文字数 ${trimmedLength} / ${CHAPTER_TITLE_TEMPLATE_MAX_LENGTH}`}
        >
          {trimmedLength}/{CHAPTER_TITLE_TEMPLATE_MAX_LENGTH}
        </span>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] font-medium text-slate-500">変数を挿入:</span>
        {CHAPTER_TITLE_PLACEHOLDERS.map((placeholder) => (
          <button
            key={placeholder.token}
            type="button"
            onClick={() => handleInsertPlaceholder(placeholder.token)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-100 text-slate-700 border border-slate-200/80 hover:bg-slate-200 active:bg-slate-300 min-h-[44px] cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <Plus className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            <span>
              {placeholder.label} {placeholder.token}
            </span>
          </button>
        ))}
      </div>

      <div id={helperId} className="space-y-1 text-[11px] text-slate-500">
        <p className="m-0">
          <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-700 font-mono">{"{N}"}</code>{" "}
          は投稿順、
          <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-700 font-mono">
            {"{YYYY/MM/DD}"}
          </code>{" "}
          は年月日になります（全ページに一括適用されます）
        </p>
        {!errorMessage && (
          <p className="m-0 text-xs text-slate-700">
            <span className="font-semibold text-slate-500">プレビュー: </span>
            <span className="font-semibold text-slate-900 break-all">{previewTitle}</span>
          </p>
        )}
      </div>

      {errorMessage && (
        <p id={errorId} role="alert" className="text-xs font-medium text-rose-600 m-0">
          {errorMessage}
        </p>
      )}

      {showStaticWarning && (
        <p
          id={warningId}
          role="status"
          className="inline-flex items-center gap-1.5 w-full px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-xs font-medium text-amber-900 m-0"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>変数が含まれていないため、全ページ同じタイトルになります</span>
        </p>
      )}
    </div>
  );
}
