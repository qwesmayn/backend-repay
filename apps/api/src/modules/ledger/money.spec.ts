import { fromUnits, toUnits } from './money.js';

describe('toUnits', () => {
  it('converts amounts to 1e-18 units', () => {
    expect(toUnits('1')).toBe(10n ** 18n);
    expect(toUnits('1.5')).toBe(15n * 10n ** 17n);
    expect(toUnits('-0.000000000000000001')).toBe(-1n);
    expect(toUnits('99999999999999999999.999999999999999999')).toBe(
      10n ** 38n - 1n,
    );
  });

  it('accepts what Postgres returns for numeric(38, 18)', () => {
    expect(toUnits('99.000000000000000000')).toBe(99n * 10n ** 18n);
    expect(toUnits('-100.000000000000000000')).toBe(-100n * 10n ** 18n);
    expect(toUnits('0')).toBe(0n);
    expect(toUnits('-0')).toBe(0n);
  });

  it.each([
    ['empty', ''],
    ['text', 'abc'],
    ['exponent', '1e5'],
    ['comma', '1,5'],
    ['spaces', ' 1'],
    ['plus sign', '+5'],
    ['no integer part', '.5'],
    ['no fraction digits', '5.'],
    ['19 fraction digits', '0.0000000000000000001'],
    ['21 integer digits', '100000000000000000000'],
  ])('rejects %s', (_name, value) => {
    expect(() => toUnits(value)).toThrow(/Invalid amount/);
  });
});

describe('fromUnits', () => {
  it('formats without trailing zeros', () => {
    expect(fromUnits(toUnits('99.500000000000000000'))).toBe('99.5');
    expect(fromUnits(toUnits('100.000000000000000000'))).toBe('100');
    expect(fromUnits(0n)).toBe('0');
    expect(fromUnits(-1n)).toBe('-0.000000000000000001');
    expect(fromUnits(toUnits('-100'))).toBe('-100');
  });

  it('adds exactly, unlike number', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(fromUnits(toUnits('0.1') + toUnits('0.2'))).toBe('0.3');
  });
});
