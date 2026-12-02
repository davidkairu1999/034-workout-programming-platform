export function toGrams(value: string): number {
  const clean = value.trim();
  if (!/^\d+(?:\.\d{1,3})?$/.test(clean)) throw new Error('Enter a load in kilograms with at most three decimal places.');
  const [whole, fraction = ''] = clean.split('.');
  const grams = Number(whole) * 1000 + Number(fraction.padEnd(3, '0'));
  if (!Number.isSafeInteger(grams) || grams < 0 || grams > 1_000_000) throw new Error('External load must be between 0 and 1,000 kg.');
  return grams;
}
export function integerValue(value: string, maximum: number, label: string): number {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > maximum) throw new Error(`${label} must be a whole number from 1 to ${maximum}.`);
  return Number(value);
}
export function kgNumber(grams: number): string {
  const whole = Math.floor(grams / 1000).toLocaleString('en-US');
  const fraction = String(grams % 1000).padStart(3, '0').replace(/0+$/, '');
  return `${whole}${fraction ? `.${fraction}` : ''}`;
}
export const loadLabel = (grams: number): string => `${kgNumber(grams)} kg`;
export const volumeLabel = (gramReps: number): string => `${kgNumber(gramReps)} kg·reps`;
export const dateLabel = (value: string): string => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
export const shortDate = (value: string): string => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
