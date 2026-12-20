/**
 * @file 排他的オプション選択用のセグメント切替ボタングループを描画し、読み取り専用時のクリック通知と 44px タップ領域を提供する。
 */
"use client";

/**
 * セグメント 1 つ分の選択肢。`value` はボタン群内で一意である前提で React の `key` にも使う。
 */
export interface SegmentedControlOption<T extends string = string> {
  /** 選択肢の値 */
  value: T;
  /** 表示ラベル */
  label: string;
}

/**
 * {@link SegmentedControl} の Props。`value` と `options[].value` の厳密一致で選択状態を判定する制御コンポーネント契約。
 */
export interface SegmentedControlProps<T extends string = string> {
  /** ボタングループのアクセシビリティラベル */
  ariaLabel: string;
  /** 選択肢配列 */
  options: readonly SegmentedControlOption<T>[];
  /** 現在選択中の値（いずれにも一致しない場合は全ボタン非選択となる） */
  value: T | null | undefined;
  /** 選択変更時ハンドラ */
  onChange: (value: T) => void;
  /** 読み取り専用状態（デモモード時など、disabled にせずクリック通知を飛ばす用途） */
  readOnly?: boolean;
  /** readOnly 状態でクリックされたときのハンドラ */
  onReadOnlyClick?: () => void;
  /** ボタン群の無効化状態 */
  disabled?: boolean;
  /** 外枠に追加するクラス名 */
  className?: string;
}

/**
 * 排他的な選択肢を `aria-pressed` 付きボタン群として描画する制御コンポーネント。
 * 押下時の分岐は `disabled`（何もしない）→ `readOnly`（`onReadOnlyClick` のみ通知し `onChange` は呼ばない）→ 通常（`onChange`）の優先順で、
 * 選択中の値を再押下した場合も `onChange` は呼ばれる。
 */
export function SegmentedControl<T extends string = string>({
  ariaLabel,
  options,
  value,
  onChange,
  readOnly = false,
  onReadOnlyClick,
  disabled = false,
  className = "",
}: SegmentedControlProps<T>) {
  const isNonInteractiveCursor = readOnly || disabled;

  return (
    <fieldset
      aria-label={ariaLabel}
      className={`inline-flex items-center bg-slate-100 p-1 rounded-xl gap-1 border-0 min-w-0 ${className}`.trim()}
    >
      <legend className="sr-only">{ariaLabel}</legend>
      {options.map((option) => {
        const isSelected = option.value === value;

        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            disabled={disabled}
            onClick={() => {
              if (disabled) {
                return;
              }
              if (readOnly) {
                onReadOnlyClick?.();
                return;
              }
              onChange(option.value);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-50 ${
              isNonInteractiveCursor ? "cursor-not-allowed" : "cursor-pointer"
            } ${
              isSelected
                ? "bg-white text-slate-900 font-bold shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </fieldset>
  );
}
