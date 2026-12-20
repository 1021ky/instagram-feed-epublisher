/**
 * @file ネイティブモーダルダイアログと背景クリック・closeDisabled による閉じ制御を統一した汎用モーダルシェルを描画する。
 */
"use client";

import * as React from "react";
import { X } from "lucide-react";
import { IconButton } from "@/components/atoms";

/**
 * 汎用モーダルダイアログコンポーネントのプロパティ。
 */
export interface ModalDialogProps {
  /** モーダルの開閉状態 */
  isOpen: boolean;
  /** 閉じる要求時のハンドラ（closeDisabled=true のときは呼ばれない） */
  onClose: () => void;
  /** ダイアログ見出し要素の ID */
  labelledBy: string;
  /** ダイアログ説明要素の ID */
  describedBy?: string;
  /** true の間は Escape キー・Backdrop クリック・閉じるボタンによるクローズを抑止する */
  closeDisabled?: boolean;
  /** 右上に閉じるボタンを表示するか */
  showCloseButton?: boolean;
  /** 右上閉じるボタンのアクセシビリティラベル */
  closeButtonLabel?: string;
  /** モーダルカード本体に追加するクラス名 */
  cardClassName?: string;
  /** モーダル内部コンテンツ */
  children: React.ReactNode;
}

/**
 * WAI-ARIA ダイアログ属性と Escape キー・背景クリックによる閉じ制御を備えた汎用モーダルシェル。
 */
export function ModalDialog({
  isOpen,
  onClose,
  labelledBy,
  describedBy,
  closeDisabled = false,
  showCloseButton = false,
  closeButtonLabel = "モーダルを閉じる",
  cardClassName = "",
  children,
}: ModalDialogProps) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleBackdropClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!closeDisabled && event.target === event.currentTarget) {
      onClose();
    }
  };

  const handleCancel = (event: React.SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    if (!closeDisabled) {
      onClose();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="fixed inset-0 z-50 m-0 h-full w-full max-h-full max-w-full border-0 bg-transparent p-4 overflow-y-auto backdrop:bg-slate-900/40 backdrop:backdrop-blur-xs"
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={handleCancel}
    >
      <div
        role="presentation"
        className="min-h-full flex items-center justify-center"
        onClick={handleBackdropClick}
      >
        <div
          className={`bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl p-6 sm:p-7 w-full max-w-lg mx-auto relative my-8 ${cardClassName}`.trim()}
        >
          {showCloseButton && (
            <IconButton
              aria-label={closeButtonLabel}
              icon={<X className="w-5 h-5" aria-hidden="true" />}
              shape="circle"
              variant="neutral"
              disabled={closeDisabled}
              onClick={onClose}
              className="absolute top-3 right-3"
            />
          )}
          {children}
        </div>
      </div>
    </dialog>
  );
}
