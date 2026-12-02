import { describe, expect, it } from 'vitest';
import { dateLabel, integerValue, kgNumber, loadLabel, shortDate, toGrams, volumeLabel } from './format';

describe('exact workout units', () => {
  it('converts decimal kilograms without floating point rounding', () => {
    expect(toGrams('60.125')).toBe(60125);
    expect(toGrams('20.2')).toBe(20200);
    expect(toGrams('0.001')).toBe(1);
    expect(toGrams(' 0002.010 ')).toBe(2010);
    expect(toGrams('1000')).toBe(1000000);
    expect(toGrams('0')).toBe(0);
  });
  it.each(['1.0001', '-1', '.5', '1.', '1e2', '1,000', '', 'Infinity', '1000.001', '9007199254740992'])('rejects unsupported load %j', value => expect(() => toGrams(value)).toThrow());
  it('keeps integer set and repetition limits strict', () => {
    expect(integerValue('12', 12, 'Sets')).toBe(12);
    for (const value of ['0', '13', '1.5', '1e1', '-1', '']) expect(() => integerValue(value, 12, 'Sets')).toThrow('Sets');
  });
  it('formats exact gram-repetition totals and UTC dates', () => {
    expect(kgNumber(5005500)).toBe('5,005.5');
    expect(volumeLabel(482425)).toBe('482.425 kg·reps');
    expect(loadLabel(1)).toBe('0.001 kg');
    expect(loadLabel(1000000)).toBe('1,000 kg');
    expect(dateLabel('2026-11-20')).toBe('Nov 20, 2026');
    expect(shortDate('2026-11-20')).toBe('Nov 20');
  });
});
