/**
 * @file フォーム項目のインラインバリデーションエラーメッセージを role="alert" 付きで描画する。
 */

/**
 * インラインフォームエラーメッセージ表示コンポーネントのプロパティ。
 */
export interface FieldErrorMessageProps {
  /** 関連する入力欄の aria-describedby から参照される要素 ID */
  id: string;
  /** 表示するエラーメッセージ（未指定・空文字・null の場合は描画しない） */
  message?: string | null;
  /** 呼び出し側での配置・余白調整用クラス */
  className?: string;
}

/**
 * 入力欄直下に配置するインラインバリデーションエラーメッセージ。
 */
export function FieldErrorMessage({ id, message, className = "" }: FieldErrorMessageProps) {
  if (!message) {
    return null;
  }

  return (
    <p id={id} role="alert" className={`text-xs font-medium text-rose-600 m-0 ${className}`.trim()}>
      {message}
    </p>
  );
}
