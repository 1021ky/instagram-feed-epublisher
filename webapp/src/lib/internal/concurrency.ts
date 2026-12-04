/**
 * @file 同時実行数制限付きで非同期タスクを並列実行するユーティリティ。
 */

/**
 * 配列の各要素に対して同時実行数の上限を守りながら非同期処理を実行し、
 * 入力と同じ順序で結果配列を返します。
 *
 * いずれかの要素でエラーが発生した場合は未着手タスクの開始を打ち切り、
 * 既に実行中のタスクが完了してから最初に発生したエラーを送出します。
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError(`concurrency must be a positive integer: ${concurrency}`);
  }
  if (items.length === 0) {
    return [];
  }

  const results = Array.from<R>({ length: items.length });
  const workerCount = Math.min(concurrency, items.length);
  let nextIndex = 0;
  let hasError = false;
  let firstError: unknown;

  /**
   * 共有インデックスから未着手の要素を順に取り出して処理するワーカー。
   * いずれかのワーカーでエラーが発生した後は、新しい要素を取り出さずに終了する。
   */
  const runWorker = async (): Promise<void> => {
    while (!hasError) {
      const currentIndex = nextIndex;
      if (currentIndex >= items.length) {
        return;
      }
      nextIndex += 1;

      try {
        results[currentIndex] = await mapper(items[currentIndex], currentIndex);
      } catch (error) {
        if (!hasError) {
          hasError = true;
          firstError = error;
        }
        return;
      }
    }
  };

  // エラー発生時も即座に reject せず実行中ワーカーの終了を待つ:
  // 呼び出し元の finally（一時ディレクトリ削除等）と実行中 I/O の競合や Unhandled Rejection を防ぐため。
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

  if (hasError) {
    throw firstError;
  }

  return results;
}
