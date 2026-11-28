import { pgEnum } from 'drizzle-orm/pg-core';

/**
 * Общие для всех модулей перечисления. Новая сеть/монета = значение здесь + миграция
 * (`ALTER TYPE … ADD VALUE`) + строка в provider_networks.
 */

/** test — провайдер `sandbox` и отдельный ledger; live — реальные биржи. */
export const modeEnum = pgEnum('mode', ['test', 'live']);
export type Mode = (typeof modeEnum.enumValues)[number];

/** Сети MVP (CUSTODIAL_PLAN §0.4). */
export const networkEnum = pgEnum('network', [
  'tron',
  'bsc',
  'ethereum',
  'arbitrum',
  'polygon',
  'base',
  'avalanche',
  'bitcoin',
  'litecoin',
  'dogecoin',
]);
export type Network = (typeof networkEnum.enumValues)[number];

/** Активы. Стейблкоин в разных сетях — один актив (баланс общий, сеть выбирается при выводе). */
export const assetEnum = pgEnum('asset', [
  'USDT',
  'USDC',
  'TRX',
  'BNB',
  'ETH',
  'POL',
  'AVAX',
  'BTC',
  'LTC',
  'DOGE',
]);
export type Asset = (typeof assetEnum.enumValues)[number];
