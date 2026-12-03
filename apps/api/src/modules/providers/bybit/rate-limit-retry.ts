import { BybitRateLimitError } from 'bybit-official-ts-sdk';

const MAX_ATTEMPTS = 6;
const BASE_DELAY_MS = 3_000;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Повторить вызов, если Bybit ответил лимитом (10006). Запрос, отбитый лимитом, биржа
 * не выполняла, поэтому повтор безопасен и для изменяющих вызовов.
 * Паузы между попытками: 3с, 6с, 12с, 24с, 48с (≈1,5 мин в худшем случае).
 */
export async function retryOnRateLimit<T>(
  fn: () => Promise<T>,
  options: { sleep?: (ms: number) => Promise<void>; onWait?: (ms: number, attempt: number) => void } = {},
): Promise<T> {
  const sleep = options.sleep ?? defaultSleep;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (!(error instanceof BybitRateLimitError) || attempt >= MAX_ATTEMPTS) {
        throw error;
      }
      const ms = BASE_DELAY_MS * 2 ** (attempt - 1);
      options.onWait?.(ms, attempt);
      await sleep(ms);
    }
  }
}
