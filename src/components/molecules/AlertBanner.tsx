/**
 * @file 画面上部やフォーム内でエラーメッセージを role="alert" のインラインバナーとして表示する。
 */

/**
 * {@link AlertBanner} の Props。閉じる操作や再試行アクションは持たず、表示・非表示は親が `message` の有無で制御する前提。
 */
export interface AlertBannerProps {
  /** 表示するエラーメッセージ */
  message: string;
  /** 外枠に追加するクラス名（マージン調整用など） */
  className?: string;
}

/**
 * エラーメッセージを `role="alert"` で即時読み上げさせるインラインバナー。info / success / warning 系の通知には `StatusBanner` を使う。
 */
export function AlertBanner({ message, className = "" }: AlertBannerProps) {
  return (
    <div
      role="alert"
      className={`p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-start gap-2 ${className}`.trim()}
    >
      <span className="font-bold">✕</span>
      <p className="flex-1">{message}</p>
    </div>
  );
}
