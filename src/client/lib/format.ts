import { CURRENCY_META, formatMoney as formatMoneyShared } from '@shared/finance/money';
import { diffDays } from '@shared/finance/dates';
import type { Currency } from '@shared/finance/types';

export function money(cents: number, currency: Currency = 'NIO'): string {
  return formatMoneyShared(cents, currency);
}

export function moneyCompact(cents: number, currency: Currency = 'NIO'): string {
  return formatMoneyShared(cents, currency, { compact: true });
}

export function currencySymbol(currency: Currency): string {
  return CURRENCY_META[currency].symbol;
}

export function currencyLabel(currency: Currency): string {
  return CURRENCY_META[currency].name;
}

export function percentFromBps(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

/** Número con separadores locales (es-NI); admite las opciones de Intl. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return value.toLocaleString('es-NI', options);
}

/**
 * Conteo con concordancia: 0 y 1 usan singular, 2 o más el plural.
 * `plural(1, 'activo', 'activos')` → "1 activo"; `plural(3, ...)` → "3 activos".
 */
export function plural(count: number, singular: string, pluralForm?: string): string {
  return `${count} ${count > 1 ? (pluralForm ?? `${singular}s`) : singular}`;
}

/**
 * Formato de fecha del negocio (Configuración → Negocio). Se aplica a todas
 * las fechas visibles; el orden predeterminado es día/mes/año.
 *
 * La preferencia vive en `globalThis` para que cualquier copia del módulo
 * (por ejemplo, durante el recambio en caliente de Vite) vea el mismo valor.
 */
type DateFormatPreference = 'dd/MM/yyyy' | 'MM/dd/yyyy' | 'yyyy-MM-dd';

const DATE_FORMAT_KEY = '__credibasDateFormat';
const DEFAULT_DATE_FORMAT: DateFormatPreference = 'dd/MM/yyyy';

function normalizeDateFormat(format: string | null | undefined): DateFormatPreference {
  return format === 'MM/dd/yyyy' || format === 'yyyy-MM-dd' ? format : DEFAULT_DATE_FORMAT;
}

export function setDateFormatPreference(format: string | null | undefined): void {
  (globalThis as unknown as Record<string, unknown>)[DATE_FORMAT_KEY] = normalizeDateFormat(format);
}

function currentDateFormat(): DateFormatPreference {
  const stored = (globalThis as unknown as Record<string, unknown>)[DATE_FORMAT_KEY];
  return normalizeDateFormat(typeof stored === 'string' ? stored : undefined);
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatDateParts(year: string, month: string, day: string): string {
  switch (currentDateFormat()) {
    case 'MM/dd/yyyy':
      return `${month}/${day}/${year}`;
    case 'yyyy-MM-dd':
      return `${year}-${month}-${day}`;
    default:
      return `${day}/${month}/${year}`;
  }
}

function dateOnlyParts(value: string): { year: string; month: string; day: string } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return { year: match[1] as string, month: match[2] as string, day: match[3] as string };
}

function zonedParts(
  date: Date,
  timezone: string,
): { year: string; month: string; day: string; hour: string; minute: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const value = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour') === '24' ? '00' : value('hour'),
    minute: value('minute'),
  };
}

export function dateLong(iso: string | null | undefined, timezone = 'America/Managua'): string {
  if (!iso) return '—';
  const dateOnly = dateOnlyParts(iso);
  if (dateOnly) return formatDateParts(dateOnly.year, dateOnly.month, dateOnly.day);

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = zonedParts(date, timezone);
  return formatDateParts(parts.year, parts.month, parts.day);
}

export function dateShort(value: string | null | undefined): string {
  if (!value) return '—';
  const dateOnly = dateOnlyParts(value);
  if (dateOnly) return formatDateParts(dateOnly.year, dateOnly.month, dateOnly.day);

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return formatDateParts(String(date.getFullYear()), pad2(date.getMonth() + 1), pad2(date.getDate()));
}

export function dateTime(iso: string | null | undefined, timezone = 'America/Managua'): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = zonedParts(date, timezone);
  const hour24 = Number(parts.hour);
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const suffix = hour24 < 12 ? 'a. m.' : 'p. m.';
  return `${formatDateParts(parts.year, parts.month, parts.day)}, ${hour12}:${parts.minute} ${suffix}`;
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `hace ${days} d`;
  return dateShort(iso);
}

export function todayDateOnly(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Managua',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

/** Días de calendario que faltan para una fecha (negativo si ya pasó). */
export function daysUntil(value: string | null | undefined, timezone = 'America/Managua'): number | null {
  if (!value) return null;

  let endDate = value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    endDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(parsed);
  }

  return diffDays(todayDateOnly(), endDate);
}

export function firstDayOfMonth(dateOnly = todayDateOnly()): string {
  return `${dateOnly.slice(0, 7)}-01`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
