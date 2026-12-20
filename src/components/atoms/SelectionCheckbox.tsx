/**
 * @file 親要素へのクリック伝播を抑止しつつ 44px 以上のタップ領域を持つネイティブチェックボックスを描画する。
 */
"use client";

import { Check } from "lucide-react";

/**
 * {@link SelectionCheckbox} の Props。チェック状態は親が保持する制御コンポーネント契約で、`onToggle` は次の状態を引数に取らない。
 */
export interface SelectionCheckboxProps {
  /** チェック状態 */
  checked: boolean;
  /** スクリーンリーダー向け操作ラベル */
  label: string;
  /** トグル時のコールバック */
  onToggle: () => void;
  /** HTML id 属性（任意） */
  id?: string;
}

/**
 * カード内やリスト項目内で使う汎用チェックボックス。
 * 親要素のクリックイベントと競合しないよう stopPropagation を内包します。
 */
export function SelectionCheckbox({ checked, label, onToggle, id }: SelectionCheckboxProps) {
  return (
    <div className="shrink-0 pt-0.5">
      <div className="relative w-11 h-11 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition cursor-pointer">
        <input
          type="checkbox"
          id={id}
          checked={checked}
          aria-label={label}
          onChange={onToggle}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onToggle();
            }
          }}
          className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none w-6 h-6 rounded-lg flex items-center justify-center transition border peer-focus-visible:ring-2 peer-focus-visible:ring-slate-400 ${
            checked
              ? "bg-slate-900 border-slate-900 text-white shadow-2xs"
              : "bg-white border-slate-300 text-transparent group-hover:border-slate-400"
          }`}
        >
          <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}
