/**
 * @file カスタム表紙画像のドラッグ＆ドロップ対応アップローダー、ガイド表示、複数違反エラーの箇条書き表示、1:1.6 プレビューを提供する。
 */
"use client";

import type * as React from "react";
import { useState } from "react";
import Image from "next/image";
import { InlineLoadingStatus } from "@/components/atoms";
import { CUSTOM_COVER_GUIDE_TEXT, CUSTOM_COVER_RESOLUTION_HINT } from "../model/custom-cover";

/**
 * カスタム表紙アップローダーコンポーネントのプロパティ。
 */
export interface CustomCoverUploaderProps {
  /** プレビュー表示用の ObjectURL（未選択時は `null`） */
  previewUrl: string | null;
  /** 選択済み元ファイル名 */
  fileName: string | null;
  /** 検証エラーメッセージ一覧（複数ある場合は箇条書きで全件表示） */
  errors: readonly string[];
  /** 画像検証・正規化処理中フラグ */
  isProcessing?: boolean;
  /** ファイル入力欄へフォーカス誘導するための Ref */
  inputRef?: React.RefObject<HTMLInputElement | null>;
  /** ファイル選択・ドロップ時のハンドラ */
  onSelectFile: (file: File) => void | Promise<boolean>;
  /** 選択済み画像の削除ハンドラ */
  onClear: () => void;
}

const COVER_FILE_INPUT_ID = "epub-custom-cover-file-input";
const COVER_GUIDE_ID = "epub-custom-cover-guide";
const COVER_ERROR_ID = "epub-custom-cover-error";

/**
 * カスタム表紙画像のアップロード・検証結果・プレビュー UI を描画する。
 */
export function CustomCoverUploader({
  previewUrl,
  fileName,
  errors,
  isProcessing = false,
  inputRef,
  onSelectFile,
  onClear,
}: CustomCoverUploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const hasErrors = errors.length > 0;
  const describedBy = hasErrors ? `${COVER_GUIDE_ID} ${COVER_ERROR_ID}` : COVER_GUIDE_ID;

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) {
      void onSelectFile(file);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLInputElement>) => {
    event.preventDefault();
    setIsDragging(false);
    handleFiles(event.dataTransfer.files);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <div id={COVER_GUIDE_ID} className="space-y-1">
        <p className="text-xs font-semibold text-slate-800">{CUSTOM_COVER_GUIDE_TEXT}</p>
        <p className="text-[11px] text-slate-500">
          {CUSTOM_COVER_RESOLUTION_HINT}（タイトル等の文字合成は行わず、1枚絵として配置されます）
        </p>
      </div>

      <label
        htmlFor={COVER_FILE_INPUT_ID}
        className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition cursor-pointer min-h-[120px] focus-within:outline-none focus-within:ring-2 focus-within:ring-slate-900 focus-within:ring-offset-2 ${
          hasErrors
            ? "border-rose-400 bg-rose-50/60"
            : isDragging
              ? "border-slate-900 bg-slate-100"
              : "border-slate-300 bg-white hover:border-slate-400"
        }`}
      >
        <input
          ref={inputRef}
          id={COVER_FILE_INPUT_ID}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          aria-invalid={hasErrors || undefined}
          aria-describedby={describedBy}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onChange={(event) => {
            handleFiles(event.currentTarget.files);
            event.currentTarget.value = "";
          }}
          className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
        />
        <span className="text-xs font-semibold text-slate-800">
          表紙画像を選択、またはここにドラッグ＆ドロップ
        </span>
        <span className="text-[11px] text-slate-500">JPEG・PNG・WebP（最大 5MB）</span>
      </label>

      {isProcessing && <InlineLoadingStatus message="表紙画像を確認・最適化しています…" />}

      {hasErrors && (
        <ul
          id={COVER_ERROR_ID}
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 space-y-1 list-none m-0"
        >
          {errors.map((message) => (
            <li key={message}>・{message}</li>
          ))}
        </ul>
      )}

      {previewUrl && (
        <div className="flex flex-col sm:flex-row items-start gap-4 pt-1">
          <div className="w-32 aspect-[5/8] rounded-lg overflow-hidden border border-slate-200 bg-white shadow-xs shrink-0">
            <Image
              src={previewUrl}
              alt="選択したカスタム表紙のプレビュー"
              width={160}
              height={256}
              unoptimized
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex flex-col gap-2 min-w-0">
            <p className="text-xs font-medium text-slate-700 break-all">
              {fileName ?? "選択済みのカスタム表紙画像"}
            </p>
            <p className="text-[11px] text-slate-500">
              書き出し時に 1600 × 2560px の JPEG へ最適化して表紙に配置します。
            </p>
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center justify-center self-start min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
            >
              画像を削除
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
