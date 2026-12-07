/**
 * @file Instagram や Facebook のアプリ内ブラウザを User-Agent から検知し、外部ブラウザでの閲覧を促す警告バナーを表示する。
 */
"use client";

import { useSyncExternalStore } from "react";
import { AlertTriangle, ExternalLink } from "lucide-react";

const inAppBrowserMarkers = ["instagram", "fban", "fbav", "fbios", "messenger"];

/** `useSyncExternalStore` 用の空購読関数。 */
function subscribeNoop(): () => void {
  return () => {};
}

/** クライアント実行時のアプリ内ブラウザ判定スナップショットを返す。 */
function getClientInAppBrowserSnapshot(): boolean {
  return isInstagramOrFacebookInAppBrowser(window.navigator.userAgent);
}

/** SSR 時のスナップショットとして常に `false` を返す。 */
function getServerInAppBrowserSnapshot(): boolean {
  return false;
}

/**
 * User-Agent 文字列から Instagram または Facebook のアプリ内ブラウザかを判定する。
 *
 * @param userAgent - 判定対象の `navigator.userAgent` 文字列
 * @returns アプリ内ブラウザであれば `true`
 */
export function isInstagramOrFacebookInAppBrowser(userAgent: string): boolean {
  const normalized = userAgent.toLowerCase();
  return inAppBrowserMarkers.some((marker) => normalized.includes(marker));
}

/**
 * アプリ内ブラウザを検知した場合に外部ブラウザでの閲覧を促す警告バナーを描画する。
 */
export function InAppBrowserAlert() {
  const visible = useSyncExternalStore(
    subscribeNoop,
    getClientInAppBrowserSnapshot,
    getServerInAppBrowserSnapshot,
  );

  if (!visible) {
    return null;
  }

  return (
    <aside className="in-app-alert" role="alert">
      <div className="in-app-alert__icon" aria-hidden="true">
        <AlertTriangle size={18} />
      </div>
      <div className="in-app-alert__body">
        <p className="in-app-alert__title">Instagram / Facebook アプリ内ブラウザを検知しました</p>
        <p className="in-app-alert__text">
          右上の「…」から Safari / Chrome などのブラウザで開いてください。EPUB
          の保存は外部ブラウザの利用をおすすめします。
        </p>
      </div>
      <ExternalLink size={18} aria-hidden="true" />
    </aside>
  );
}
