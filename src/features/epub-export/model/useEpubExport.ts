/**
 * @file EPUB 装丁設定の保持、ユーザー名の自動補完、生成 API 呼び出しと Blob URL ライフサイクル、エクスポートモーダル開閉を一元管理する。
 */
"use client";

import type * as React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { requestEpub } from "@/lib/client/epub";
import type { FeedFilter } from "@/lib/client/instagram";
import { getClientLogger } from "@/lib/client/logger";
import { validateChapterTitleTemplate, validateEditorialText, validateEpubTitle } from "@/lib/epub";
import type {
  CoverSelectionMode,
  EpubCustomSettings,
  EpubSortOrder,
  ExportProgress,
  FeedPostItem,
} from "@/types/ui";
import {
  CUSTOM_COVER_REQUIRED_ERROR,
  formatCoverErrorBullets,
  normalizeCoverImageToJpegDataUrl,
  validateCustomCoverFile,
} from "./custom-cover";
import {
  applyUsernameDefaultsToSettings,
  buildEpubExportPayload,
  createDemoEpubSettings,
  createInitialEpubSettings,
  INITIAL_EXPORT_PROGRESS,
  resolveExportFilename,
  resolveRecommendedBookTitle,
} from "./export-payload";

const logger = getClientLogger("features.epub-export");

/**
 * EPUB 書き出し管理フックが受け取る外部状態および連携コールバック。
 */
export interface UseEpubExportOptions {
  /** 現在アクティブなユーザー名（'@' なし） */
  username: string;
  /** デモ体験モードで動作しているか */
  isDemoMode: boolean;
  /** ページ共通エラー状態への通知コールバック */
  onError: (message: string | null) => void;
}

/**
 * EPUB 生成実行時に呼び出し側から渡す実行コンテキスト。
 */
export interface GenerateEpubParams {
  /** アプリ本体を利用可能か（ログイン済みまたはデモモード） */
  canUseApp: boolean;
  /** 正規化済みのフィード絞り込み条件 */
  filter: FeedFilter;
  /** EPUB 収録対象として選択されている投稿一覧 */
  selectedPosts: FeedPostItem[];
}

/**
 * EPUB 装丁設定、生成進捗、モーダル開閉、ダウンロード・リセット操作をまとめた戻り値。
 */
export interface UseEpubExportResult {
  /** 現在の EPUB 装丁・メタデータ設定 */
  customSettings: EpubCustomSettings;
  /** 装丁設定の更新関数 */
  setCustomSettings: React.Dispatch<React.SetStateAction<EpubCustomSettings>>;
  /** 投稿の並び順のみを更新するハンドラ */
  setSortOrder: (sortOrder: EpubSortOrder) => void;
  /** 各ページの章タイトルテンプレートのみを更新するハンドラ */
  setChapterTitleTemplate: (chapterTitleTemplate: string) => void;
  /** 表紙モード（テーマ / カスタム画像）を切り替えるハンドラ */
  setCoverMode: (mode: CoverSelectionMode) => void;
  /** カスタム表紙プレビュー用 ObjectURL（未選択時は `null`） */
  coverPreviewUrl: string | null;
  /** 選択済みカスタム表紙の元ファイル名 */
  coverFileName: string | null;
  /** カスタム表紙の検証エラーメッセージ一覧 */
  coverErrors: string[];
  /** カスタム表紙の検証・正規化処理中フラグ */
  isProcessingCover: boolean;
  /** カスタム表紙ファイル入力欄へフォーカス誘導するための Ref */
  coverInputRef: React.RefObject<HTMLInputElement | null>;
  /** カスタム表紙画像を検証・正規化して設定するハンドラ */
  selectCustomCoverFile: (file: File) => Promise<boolean>;
  /** カスタム表紙画像とプレビューをクリアするハンドラ */
  clearCustomCover: () => void;
  /** 現在のユーザー名に応じた推奨書籍タイトル */
  recommendedTitle: string;
  /** EPUB 生成・書き出しの進行状態 */
  exportProgress: ExportProgress;
  /** EPUB 生成処理中フラグ */
  isGenerating: boolean;
  /** エクスポートモーダルの開閉状態 */
  isModalOpen: boolean;
  /** エクスポートモーダルを開くハンドラ */
  openModal: () => void;
  /** エクスポートモーダルを閉じるハンドラ */
  closeModal: () => void;
  /** 装丁フォームのバリデーションエラー表示フラグ */
  showValidationErrors: boolean;
  /** 書籍タイトル入力欄へフォーカス誘導するための Ref */
  titleInputRef: React.RefObject<HTMLInputElement | null>;
  /** 章タイトルテンプレート入力欄へフォーカス誘導するための Ref */
  chapterTitleInputRef: React.RefObject<HTMLInputElement | null>;
  /** デモ体験モード用の装丁設定を適用するハンドラ */
  applyDemoSettings: (demoUsername: string) => void;
  /** 装丁設定・バリデーション状態・生成済みリソースを初期化するハンドラ（ユーザー名指定時は推奨初期値を再補完） */
  resetExportState: (nextUsername?: string) => void;
  /** EPUB 生成 API 呼び出しと初回ダウンロードを実行するハンドラ */
  generateEpub: (params: GenerateEpubParams) => Promise<void>;
  /** 生成済みの Blob URL を用いて EPUB を再ダウンロードするハンドラ */
  redownload: () => void;
}

/**
 * Blob URL を使ってブラウザに EPUB ファイルをダウンロードさせる。
 */
function triggerBrowserDownload(url: string, filename: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

/**
 * EPUB 装丁設定、生成 API 実行、Blob URL 解放、エクスポートモーダル開閉を一元管理するフック。
 */
export function useEpubExport({
  username,
  isDemoMode,
  onError,
}: UseEpubExportOptions): UseEpubExportResult {
  const [customSettings, setCustomSettings] = useState<EpubCustomSettings>(() =>
    applyUsernameDefaultsToSettings(createInitialEpubSettings(), username),
  );
  const [prevUsername, setPrevUsername] = useState(username);
  const [exportProgress, setExportProgress] = useState<ExportProgress>(INITIAL_EXPORT_PROGRESS);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [coverFileName, setCoverFileName] = useState<string | null>(null);
  const [coverErrors, setCoverErrors] = useState<string[]>([]);
  const [isProcessingCover, setIsProcessingCover] = useState(false);
  const downloadUrlRef = useRef<string | null>(null);
  const coverPreviewUrlRef = useRef<string | null>(null);
  const coverSelectionTokenRef = useRef(0);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const chapterTitleInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  if (prevUsername !== username) {
    setPrevUsername(username);
    setCustomSettings((current) => applyUsernameDefaultsToSettings(current, username));
  }

  const recommendedTitle = resolveRecommendedBookTitle(username);
  const isGenerating = exportProgress.status === "generating";

  const revokeCurrentDownloadUrl = useCallback(() => {
    if (downloadUrlRef.current) {
      window.URL.revokeObjectURL(downloadUrlRef.current);
      downloadUrlRef.current = null;
    }
  }, []);

  const revokeCurrentCoverPreviewUrl = useCallback(() => {
    if (coverPreviewUrlRef.current) {
      window.URL.revokeObjectURL(coverPreviewUrlRef.current);
      coverPreviewUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (downloadUrlRef.current) {
        window.URL.revokeObjectURL(downloadUrlRef.current);
      }
      if (coverPreviewUrlRef.current) {
        window.URL.revokeObjectURL(coverPreviewUrlRef.current);
      }
    };
  }, []);

  const clearCustomCover = useCallback(() => {
    coverSelectionTokenRef.current += 1;
    revokeCurrentCoverPreviewUrl();
    setCoverPreviewUrl(null);
    setCoverFileName(null);
    setCoverErrors([]);
    setIsProcessingCover(false);
    setCustomSettings((prev) => ({ ...prev, coverImageDataUrl: undefined }));
  }, [revokeCurrentCoverPreviewUrl]);

  const setCoverMode = useCallback(
    (mode: CoverSelectionMode) => {
      if (mode === "theme") {
        clearCustomCover();
      }
      setCustomSettings((prev) => ({ ...prev, coverMode: mode }));
    },
    [clearCustomCover],
  );

  const selectCustomCoverFile = useCallback(
    async (file: File): Promise<boolean> => {
      const requestToken = coverSelectionTokenRef.current + 1;
      coverSelectionTokenRef.current = requestToken;
      setIsProcessingCover(true);
      setCoverErrors([]);

      try {
        const errors = await validateCustomCoverFile(file);
        if (coverSelectionTokenRef.current !== requestToken) {
          return false;
        }
        if (errors.length > 0) {
          revokeCurrentCoverPreviewUrl();
          setCoverPreviewUrl(null);
          setCoverFileName(null);
          setCustomSettings((prev) => ({ ...prev, coverImageDataUrl: undefined }));
          setCoverErrors(errors);
          return false;
        }

        const normalizedDataUrl = await normalizeCoverImageToJpegDataUrl(file);
        if (coverSelectionTokenRef.current !== requestToken) {
          return false;
        }
        const nextPreviewUrl = window.URL.createObjectURL(file);
        revokeCurrentCoverPreviewUrl();
        coverPreviewUrlRef.current = nextPreviewUrl;
        setCoverPreviewUrl(nextPreviewUrl);
        setCoverFileName(file.name);
        setCoverErrors([]);
        setCustomSettings((prev) => ({
          ...prev,
          coverMode: "custom",
          coverImageDataUrl: normalizedDataUrl,
        }));
        onError(null);
        return true;
      } catch (error) {
        if (coverSelectionTokenRef.current !== requestToken) {
          return false;
        }
        logger.error("カスタム表紙画像の読み込み・正規化に失敗しました", { error });
        revokeCurrentCoverPreviewUrl();
        setCoverPreviewUrl(null);
        setCoverFileName(null);
        setCustomSettings((prev) => ({ ...prev, coverImageDataUrl: undefined }));
        setCoverErrors(["画像の読み込みに失敗しました。別の画像でお試しください。"]);
        return false;
      } finally {
        if (coverSelectionTokenRef.current === requestToken) {
          setIsProcessingCover(false);
        }
      }
    },
    [onError, revokeCurrentCoverPreviewUrl],
  );

  const setSortOrder = useCallback((sortOrder: EpubSortOrder) => {
    setCustomSettings((prev) => ({ ...prev, sortOrder }));
  }, []);

  const setChapterTitleTemplate = useCallback((chapterTitleTemplate: string) => {
    setCustomSettings((prev) => ({ ...prev, chapterTitleTemplate }));
  }, []);

  const openModal = useCallback(() => {
    setIsModalOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
  }, []);

  const applyDemoSettings = useCallback(
    (demoUsername: string) => {
      clearCustomCover();
      setCustomSettings(createDemoEpubSettings(demoUsername));
      setShowValidationErrors(false);
    },
    [clearCustomCover],
  );

  const resetExportState = useCallback(
    (nextUsername?: string) => {
      revokeCurrentDownloadUrl();
      clearCustomCover();
      const base = createInitialEpubSettings();
      setCustomSettings(nextUsername ? applyUsernameDefaultsToSettings(base, nextUsername) : base);
      setExportProgress(INITIAL_EXPORT_PROGRESS);
      setIsModalOpen(false);
      setShowValidationErrors(false);
    },
    [clearCustomCover, revokeCurrentDownloadUrl],
  );

  const redownload = useCallback(() => {
    if (downloadUrlRef.current) {
      triggerBrowserDownload(downloadUrlRef.current, resolveExportFilename(isDemoMode));
    }
  }, [isDemoMode]);

  const generateEpub = useCallback(
    async ({ canUseApp, filter, selectedPosts }: GenerateEpubParams) => {
      if (!canUseApp) {
        onError("先にログインしてください");
        return;
      }
      if (selectedPosts.length === 0) {
        onError("収録する投稿が1件も選択されていません。投稿を選択してください。");
        return;
      }
      const chapterTitleError = validateChapterTitleTemplate(customSettings.chapterTitleTemplate);
      if (chapterTitleError) {
        setShowValidationErrors(true);
        onError(chapterTitleError);
        chapterTitleInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        chapterTitleInputRef.current?.focus();
        return;
      }
      const titleError = validateEpubTitle(customSettings.title);
      if (titleError) {
        setShowValidationErrors(true);
        onError(titleError);
        titleInputRef.current?.focus();
        return;
      }
      if (customSettings.coverMode === "custom" && !customSettings.coverImageDataUrl) {
        setShowValidationErrors(true);
        setCoverErrors((prev) => (prev.length > 0 ? prev : [CUSTOM_COVER_REQUIRED_ERROR]));
        onError(
          coverErrors.length > 0
            ? formatCoverErrorBullets(coverErrors)
            : CUSTOM_COVER_REQUIRED_ERROR,
        );
        coverInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        coverInputRef.current?.focus();
        return;
      }
      const editorialChecks: Array<{ label: string; value?: string }> = [
        { label: "まえがき", value: customSettings.preface },
        { label: "あとがき", value: customSettings.afterword },
        { label: "著者紹介文", value: customSettings.authorIntroduction },
      ];
      for (const check of editorialChecks) {
        const editorialError = validateEditorialText(check.value ?? "", check.label);
        if (editorialError) {
          setShowValidationErrors(true);
          onError(editorialError);
          return;
        }
      }

      setShowValidationErrors(false);
      onError(null);
      setIsModalOpen(true);
      revokeCurrentDownloadUrl();
      setExportProgress({
        status: "generating",
        progress: 20,
        message: "投稿を並び替えてEPUBを生成しています…",
      });

      try {
        const payload = buildEpubExportPayload({
          filter,
          settings: customSettings,
          selectedPosts,
        });

        const epubBlob = await requestEpub(payload, { demoMode: isDemoMode });

        setExportProgress({
          status: "generating",
          progress: 80,
          message: "EPUBを書き出しました。ダウンロードを開始しています…",
        });

        const url = window.URL.createObjectURL(epubBlob);
        downloadUrlRef.current = url;
        triggerBrowserDownload(url, resolveExportFilename(isDemoMode));

        setExportProgress({
          status: "completed",
          progress: 100,
          message:
            "ダウンロードが始まりました。保存した EPUB ファイルをお好みの電子書籍リーダーで開いてご利用ください。",
          downloadUrl: url,
        });
        setIsModalOpen(true);
      } catch (e) {
        logger.error("EPUB生成に失敗しました", { error: e });
        const message = e instanceof Error ? e.message : "EPUB生成に失敗しました";
        onError(message);
        setExportProgress({
          status: "error",
          progress: 0,
          message: "EPUBの生成に失敗しました。",
          error: message,
        });
        setIsModalOpen(true);
      }
    },
    [coverErrors, customSettings, isDemoMode, onError, revokeCurrentDownloadUrl],
  );

  return {
    customSettings,
    setCustomSettings,
    setSortOrder,
    setChapterTitleTemplate,
    setCoverMode,
    coverPreviewUrl,
    coverFileName,
    coverErrors,
    isProcessingCover,
    coverInputRef,
    selectCustomCoverFile,
    clearCustomCover,
    recommendedTitle,
    exportProgress,
    isGenerating,
    isModalOpen,
    openModal,
    closeModal,
    showValidationErrors,
    titleInputRef,
    chapterTitleInputRef,
    applyDemoSettings,
    resetExportState,
    generateEpub,
    redownload,
  };
}
