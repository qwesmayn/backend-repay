import { ConfigType } from '@nestjs/config';
import { BybitClient } from 'bybit-official-ts-sdk';
import bybitConfig from '../../../config/bybit.config.js';

export const BYBIT_CLIENT = Symbol('BYBIT_CLIENT');

export function createBybitClient(
  config: ConfigType<typeof bybitConfig>,
): BybitClient {
  return new BybitClient({
    apiKey: config.apiKey,
    apiSecret: config.apiSecret,
    testnet: config.testnet,
  });
}
