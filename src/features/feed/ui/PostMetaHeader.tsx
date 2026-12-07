/**
 * @file 投稿カード上部の投稿日時表示を HTML5 フレーズ要素として描画する。
 */
"use client";

import { Calendar } from "lucide-react";

/**
 * 投稿カード上部の投稿日時ヘッダーの Props。
 */
export interface PostMetaHeaderProps {
  /** 表示用に整形済みの日時文字列 */
  formattedDate: string;
  /** time 要素の dateTime 属性用 ISO 文字列 */
  isoTimestamp: string;
  /** 右上に独立配置される元投稿リンクとの重なりを避けるための右余白を確保するか */
  reserveLinkSpace?: boolean;
}

/**
 * 投稿日時をカレンダーアイコン付きで描画します。
 */
export function PostMetaHeader({
  formattedDate,
  isoTimestamp,
  reserveLinkSpace = false,
}: PostMetaHeaderProps) {
  return (
    <span
      className={`flex items-center gap-1 min-w-0 min-h-[28px] text-xs font-semibold text-slate-500 ${
        reserveLinkSpace ? "pr-16" : ""
      }`.trim()}
    >
      <Calendar className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
      <time dateTime={isoTimestamp} className="truncate">
        {formattedDate}
      </time>
    </span>
  );
}
