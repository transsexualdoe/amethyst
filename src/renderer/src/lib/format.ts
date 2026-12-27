const wholeNumber = new Intl.NumberFormat('en-US');
const dateFormats = new Map<string | undefined, Intl.DateTimeFormat>();

/** `3:07`, or `1:02:05` for an hour and more. */
export function formatClock(milliseconds: number): string {
  const seconds = Math.floor(Math.max(milliseconds, 0) / 1_000) || 0;
  const minutes = Math.floor(seconds / 60);
  const tail = String(seconds % 60).padStart(2, '0');
  if (minutes < 60) return `${minutes}:${tail}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${tail}`;
}

/** `3 hours, 12 minutes`, with the two largest units that matter. */
export function formatLength(milliseconds: number): string {
  const minutes = Math.round(milliseconds / 60_000);
  if (minutes < 1) return 'less than a minute';
  const parts: [number, string][] = [
    [Math.floor(minutes / 1_440), 'day'],
    [Math.floor((minutes % 1_440) / 60), 'hour'],
    [minutes % 60, 'minute'],
  ];
  return parts
    .filter(([amount]) => amount > 0)
    .slice(0, 2)
    .map(([amount, unit]) => formatCount(amount, unit))
    .join(', ');
}

export function formatCount(amount: number, noun: string): string {
  return `${wholeNumber.format(amount)} ${noun}${amount === 1 ? '' : 's'}`;
}

/** A medium-length date. Apple also sends lone years, which are shown as they are. */
export function formatDate(value: string | undefined, locale?: string): string {
  if (!value) return '';
  if (/^\d{4}$/.test(value)) return value;
  const date = parseDate(value);
  if (Number.isNaN(date.getTime())) return '';
  let format = dateFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
    dateFormats.set(locale, format);
  }
  return format.format(date);
}

export function formatYear(value: string | undefined): string {
  return /^\d{4}/.exec(value ?? '')?.[0] ?? '';
}

/** `new Date('2025-03-01')` is midnight in London, so a day early in New York. */
function parseDate(value: string): Date {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
}
