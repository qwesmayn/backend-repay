import { providerQueueName } from './queue.constants.js';

describe('providerQueueName', () => {
  it('builds per-account queue name without colons', () => {
    const id = '0b8f3c1e-4a5d-4e7b-9c2a-1f6d8e9a0b1c';
    expect(providerQueueName(id)).toBe(`provider-${id}`);
    expect(providerQueueName(id)).not.toContain(':');
  });

  it('rejects empty or unsafe account id', () => {
    expect(() => providerQueueName('')).toThrow();
    expect(() => providerQueueName('a:b')).toThrow();
  });
});
