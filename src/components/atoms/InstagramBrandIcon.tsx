/**
 * @file アプリ全体で共有する Instagram ブランドロゴの SVG アイコンを描画する。
 */

/**
 * {@link InstagramBrandIcon} の Props。`aria-label` の有無で装飾アイコンか意味を持つ画像かが切り替わる。
 */
export interface InstagramBrandIconProps {
  /** サイズ等を指定するクラス名 */
  className?: string;
  /** 装飾アイコンとしてスクリーンリーダーから隠すか（aria-label 未指定時は true） */
  "aria-hidden"?: boolean;
  /** アイコン単独で意味を持たせる場合のラベル */
  "aria-label"?: string;
}

const INSTAGRAM_ICON_PATH =
  "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z";

/**
 * Instagram ロゴの SVG を `currentColor` で描画する。
 * `aria-label` 指定時は `role="img"` を付与して読み上げ対象とし、未指定時は既定で `aria-hidden` として装飾扱いにする（`aria-hidden` 明示指定が優先）。
 */
export function InstagramBrandIcon({
  className = "w-4 h-4",
  "aria-hidden": ariaHidden,
  "aria-label": ariaLabel,
}: InstagramBrandIconProps) {
  const hasLabel = Boolean(ariaLabel);
  const resolvedAriaHidden = ariaHidden ?? !hasLabel;

  return (
    <svg
      className={`fill-current shrink-0 ${className}`.trim()}
      viewBox="0 0 24 24"
      aria-hidden={resolvedAriaHidden}
      aria-label={ariaLabel}
      role={hasLabel ? "img" : undefined}
    >
      <path d={INSTAGRAM_ICON_PATH} />
    </svg>
  );
}
