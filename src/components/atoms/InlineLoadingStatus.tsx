/**
 * @file 軽量な非同期処理の進行状況をスピナー付きメッセージとして aria-live="polite" で通知する。
 */
import { Loader2 } from "lucide-react";

/**
 * {@link InlineLoadingStatus} の Props。`className` 未指定時は上余白 `pt-1` が適用され、指定時は置き換えとなる。
 */
export interface InlineLoadingStatusProps {
  /** 表示するステータスメッセージ */
  message: string;
  /** 外枠に追加するクラス名 */
  className?: string;
}

/**
 * インラインのローディングステータス表示コンポーネント。
 */
export function InlineLoadingStatus({ message, className = "pt-1" }: InlineLoadingStatusProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center gap-1.5 text-xs text-slate-500 ${className}`.trim()}
    >
      <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
