import { BybitApiError, BybitRateLimitError } from 'bybit-official-ts-sdk';
import { retryOnRateLimit } from './rate-limit-retry.js';

const rateLimited = () =>
  new BybitRateLimitError('Rate limited', 200, {}, undefined, {
    retCode: 10006,
    retMsg: 'Too many visits.',
  });

describe('retryOnRateLimit', () => {
  it('retries after rate limit with growing pauses and returns the result', async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(rateLimited())
      .mockRejectedValueOnce(rateLimited())
      .mockResolvedValue('ok');

    await expect(retryOnRateLimit(fn, { sleep })).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([3000, 6000]);
  });

  it('gives up after max attempts', async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const fn = vi.fn<() => Promise<string>>().mockRejectedValue(rateLimited());

    await expect(retryOnRateLimit(fn, { sleep })).rejects.toBeInstanceOf(BybitRateLimitError);
    expect(fn).toHaveBeenCalledTimes(6);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([3000, 6000, 12000, 24000, 48000]);
  });

  it('does not retry other errors', async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const error = new BybitApiError({
      retCode: 141007,
      retMsg: 'Permission invalid',
      result: {},
      retExtInfo: {},
      time: 0,
    } as never);
    const fn = vi.fn<() => Promise<string>>().mockRejectedValue(error);

    await expect(retryOnRateLimit(fn, { sleep })).rejects.toBe(error);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
