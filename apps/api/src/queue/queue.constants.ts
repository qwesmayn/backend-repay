export const QUEUE = {
  /** Доставка вебхуков мерчантам (наполняется из outbox-таблицы). */
  webhookDelivery: 'webhook-delivery',
} as const;

/**
 * Очередь изменяющих вызовов одного аккаунта биржи (переводы, ордера, выводы).
 * Обрабатывается строго с concurrency = 1: rate limit биржи и отсутствие гонок по балансу.
 */
export function providerQueueName(accountId: string): string {
  if (!/^[\w-]+$/.test(accountId)) {
    throw new Error(`Invalid provider account id: ${accountId}`);
  }
  return `provider-${accountId}`;
}
