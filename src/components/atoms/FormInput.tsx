/**
 * @file 通常・エラー・読み取り専用の状態スタイルと 44px 以上のタップ領域を統一した汎用フォーム入力欄を描画する。
 */
"use client";

import type * as React from "react";

/**
 * 汎用フォーム入力コンポーネントのプロパティ。
 */
export interface FormInputProps extends Omit<React.ComponentPropsWithoutRef<"input">, "className"> {
  /** 入力要素へフォーカス制御などを行うための Ref */
  ref?: React.Ref<HTMLInputElement>;
  /** バリデーションエラー状態（true 時はエラー枠線と aria-invalid="true" を適用） */
  isInvalid?: boolean;
  /** 呼び出し側での配置・余白調整用クラス */
  className?: string;
}

/**
 * 入力欄の読み取り専用・バリデーションエラー状態に応じたクラス文字列を返す。
 */
function resolveInputStateClassName(readOnly: boolean, isInvalid: boolean): string {
  if (readOnly) {
    return "bg-slate-100/70 border border-slate-200 text-slate-600 cursor-not-allowed";
  }
  if (isInvalid) {
    return "bg-rose-50/40 border border-rose-400 focus:bg-white focus:border-rose-500 focus:ring-2 focus:ring-rose-100";
  }
  return "bg-slate-50 border border-slate-200 focus:bg-white focus:border-slate-400 focus:ring-2 focus:ring-slate-100";
}

/**
 * 通常・エラー・読み取り専用のスタイルとアクセシビリティ属性を統一したフォーム入力要素。
 */
export function FormInput({
  ref,
  isInvalid,
  readOnly = false,
  className = "",
  "aria-invalid": ariaInvalid,
  ...rest
}: FormInputProps) {
  const stateClassName = resolveInputStateClassName(Boolean(readOnly), Boolean(isInvalid));

  return (
    <input
      ref={ref}
      readOnly={readOnly}
      aria-invalid={ariaInvalid ?? isInvalid}
      className={`w-full px-3 py-2 text-sm rounded-xl outline-none transition min-h-[44px] ${stateClassName} ${className}`.trim()}
      {...rest}
    />
  );
}
