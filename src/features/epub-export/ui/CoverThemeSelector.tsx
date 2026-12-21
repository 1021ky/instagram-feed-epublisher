/**
 * @file EPUB の表紙カラーテーマおよびカスタム画像オプションをカード形式のラジオボタングループで表示し、クリックおよび矢印キーによる選択切替を提供する。
 */
"use client";

import { COVER_THEMES } from "@/lib/epub";
import type { CoverSelectionMode, CoverThemeId } from "@/types/ui";

/**
 * 表紙テーマ選択コンポーネントのプロパティ。
 */
export interface CoverThemeSelectorProps {
  /** 現在選択されている表紙テーマ ID */
  selectedTheme: CoverThemeId;
  /** 現在の表紙選択モード（未指定時は `"theme"`） */
  coverMode?: CoverSelectionMode;
  /** 表紙テーマ変更時のコールバック */
  onChange: (themeId: CoverThemeId) => void;
  /** 6枠目の「カスタム画像」ラジオ選択時のコールバック */
  onSelectCustom?: () => void;
}

/**
 * EPUB 表紙テーマとカスタム画像の視覚的な選択 UI を表示する。
 */
export function CoverThemeSelector({
  selectedTheme,
  coverMode = "theme",
  onChange,
  onSelectCustom,
}: CoverThemeSelectorProps) {
  const isCustomSelected = coverMode === "custom";

  return (
    <fieldset className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 border-0 p-0 m-0 min-w-0">
      <legend className="sr-only">表紙テーマ</legend>
      {COVER_THEMES.map((theme) => {
        const isSelected = !isCustomSelected && theme.id === selectedTheme;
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
      <label
        className={`relative p-4 rounded-2xl border border-dashed text-left cursor-pointer transition min-h-[140px] flex flex-col justify-between overflow-hidden bg-slate-50 text-slate-800 shadow-xs focus-within:outline-none focus-within:ring-2 focus-within:ring-slate-900 focus-within:ring-offset-2 ${
          isCustomSelected
            ? "ring-2 ring-slate-900 ring-offset-2 border-slate-900 bg-white"
            : "border-slate-300 hover:border-slate-400 hover:bg-white hover:shadow-sm"
        }`}
      >
        <input
          className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
          type="radio"
          name="cover-theme"
          data-theme-id="custom"
          value="custom"
          checked={isCustomSelected}
          onChange={() => onSelectCustom?.()}
        />
        <div>
          <span className="block w-8 h-1.5 rounded-full mb-3 bg-slate-400" />
          <span className="block font-bold text-xs sm:text-sm mb-1">カスタム画像</span>
        </div>
        <span className="block text-[11px] leading-relaxed text-slate-600">
          1枚絵の画像をそのまま表紙に使用
        </span>
      </label>
    </fieldset>
  );
}
