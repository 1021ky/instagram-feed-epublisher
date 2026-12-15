/**
 * @file EPUB の表紙カラーテーマをカード形式のラジオボタングループで表示し、クリックおよび矢印キーによる選択切替を提供する。
 */
"use client";

import { COVER_THEMES } from "@/lib/epub";
import type { CoverThemeId } from "@/types/ui";

/**
 * 表紙テーマ選択コンポーネントのプロパティ。
 */
export interface CoverThemeSelectorProps {
  /** 現在選択されている表紙テーマ ID */
  selectedTheme: CoverThemeId;
  /** 表紙テーマ変更時のコールバック */
  onChange: (themeId: CoverThemeId) => void;
}

/**
 * EPUB 表紙テーマの視覚的な選択 UI を表示する。
 */
export function CoverThemeSelector({ selectedTheme, onChange }: CoverThemeSelectorProps) {
  return (
    <fieldset className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 border-0 p-0 m-0 min-w-0">
      <legend className="sr-only">表紙テーマ</legend>
      {COVER_THEMES.map((theme) => {
        const isSelected = theme.id === selectedTheme;
        return (
          <label
            key={theme.id}
            className={`relative p-4 rounded-2xl border text-left cursor-pointer transition min-h-[140px] flex flex-col justify-between overflow-hidden shadow-xs focus-within:outline-none focus-within:ring-2 focus-within:ring-slate-900 focus-within:ring-offset-2 ${
              isSelected
                ? "ring-2 ring-slate-900 ring-offset-2 border-transparent"
                : "border-slate-200/80 hover:border-slate-300 hover:shadow-sm"
            }`}
            style={{ background: theme.cardBackground, color: theme.textColor }}
          >
            <input
              className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
              type="radio"
              name="cover-theme"
              data-theme-id={theme.id}
              value={theme.id}
              checked={isSelected}
              onChange={() => onChange(theme.id)}
            />
            <div>
              <span
                className="block w-8 h-1.5 rounded-full mb-3"
                style={{ background: theme.accentColor }}
              />
              <span className="block font-bold text-xs sm:text-sm mb-1">{theme.name}</span>
            </div>
            <span
              className="block text-[11px] leading-relaxed opacity-85"
              style={{ color: theme.metaColor }}
            >
              {theme.description}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
