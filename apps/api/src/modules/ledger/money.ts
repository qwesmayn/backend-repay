/**
 * Суммы ledger без float: строка из Postgres ↔ bigint в единицах 1e-18.
 * Формат совпадает с колонкой numeric(38, 18): до 20 цифр до точки и до 18 после.
 * Лишние знаки — ошибка, а не округление: молча терять деньги нельзя.
 */

const SCALE = 18;
const UNIT = 10n ** BigInt(SCALE);
const AMOUNT = /^(-)?(\d{1,20})(?:\.(\d{1,18}))?$/;

export function toUnits(value: string): bigint {
  const match = AMOUNT.exec(value);
  if (!match) {
    throw new Error(`Invalid amount: "${value}"`);
  }
  const [, sign, integer, fraction = ''] = match;
  const units = BigInt(integer!) * UNIT + BigInt(fraction.padEnd(SCALE, '0'));
  return sign ? -units : units;
}

export function fromUnits(units: bigint): string {
  const sign = units < 0n ? '-' : '';
  const abs = units < 0n ? -units : units;
  const fraction = (abs % UNIT)
    .toString()
    .padStart(SCALE, '0')
    .replace(/0+$/, '');
  return `${sign}${abs / UNIT}${fraction ? `.${fraction}` : ''}`;
}
