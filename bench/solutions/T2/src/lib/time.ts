export type Clock = () => Date;

const systemClock: Clock = () => new Date();

let clock: Clock = systemClock;

export function now(): Date {
  return clock();
}

export function setClock(next: Clock | null): void {
  clock = next ?? systemClock;
}

export function formatDay(value: Date | string | number): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid date: ${String(value)}`);
  }
  return date.toISOString().slice(0, 10);
}

export function addDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * 86_400_000);
}

export function today(): string {
  return formatDay(now());
}

export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86_400_000);
}
