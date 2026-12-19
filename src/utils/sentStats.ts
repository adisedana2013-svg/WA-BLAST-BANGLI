import { TaxPayer } from '../types.ts';

const INDONESIAN_MONTHS: Record<string, number> = {
  januari: 0,
  jan: 0,
  februari: 1,
  feb: 1,
  pebruari: 1,
  maret: 2,
  mar: 2,
  april: 3,
  apr: 3,
  mei: 4,
  may: 4,
  juni: 5,
  jun: 5,
  juli: 6,
  jul: 6,
  agustus: 7,
  agu: 7,
  agt: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  oktober: 9,
  okt: 9,
  oct: 9,
  november: 10,
  nov: 10,
  nopember: 10,
  nop: 10,
  desember: 11,
  des: 11,
  dec: 11
};

const PLACEHOLDER_SENT_VALUES = new Set([
  '-',
  '--',
  'belum',
  'belum pernah',
  'belum pernah di-wa',
  'pending',
  'tertunda',
  'null',
  'undefined',
  'nan',
  'n/a',
  'na',
  '0',
  'false',
  'tidak ada'
]);

const SENT_STATUS_VALUES = new Set([
  'sent',
  'terkirim',
  'terkirim (sent)',
  'sudah di-wa',
  'sudah di wa',
  'sudah terkirim',
  'sudah',
  'terkirim wa',
  'done',
  'success',
  'berhasil'
]);

export function parseFlexibleDate(dateStr?: string): Date | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD (treat pure date as local midnight to avoid UTC day shift)
  const isoDateOnly = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoDateOnly) {
    return new Date(Number(isoDateOnly[1]), Number(isoDateOnly[2]) - 1, Number(isoDateOnly[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY with optional HH:mm(:ss)
  const dmyMatch = trimmed.match(
    /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[T\s]+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/
  );
  if (dmyMatch) {
    return new Date(
      Number(dmyMatch[3]),
      Number(dmyMatch[2]) - 1,
      Number(dmyMatch[1]),
      Number(dmyMatch[4] || 0),
      Number(dmyMatch[5] || 0),
      Number(dmyMatch[6] || 0)
    );
  }

  // Indonesian text format e.g. "15 Desember 2026" or "15 Desember 2026 pk 10.30 WITA"
  const idTextMatch = trimmed.match(
    /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:.*?\b(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/
  );
  if (idTextMatch) {
    const monthKey = idTextMatch[2].toLowerCase();
    if (monthKey in INDONESIAN_MONTHS) {
      return new Date(
        Number(idTextMatch[3]),
        INDONESIAN_MONTHS[monthKey],
        Number(idTextMatch[1]),
        Number(idTextMatch[4] || 0),
        Number(idTextMatch[5] || 0),
        Number(idTextMatch[6] || 0)
      );
    }
  }

  // YYYY-MM-DD HH:mm(:ss)
  const sqlMatch = trimmed.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/
  );
  if (sqlMatch) {
    return new Date(
      Number(sqlMatch[1]),
      Number(sqlMatch[2]) - 1,
      Number(sqlMatch[3]),
      Number(sqlMatch[4]),
      Number(sqlMatch[5]),
      Number(sqlMatch[6] || 0)
    );
  }

  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function isSentStatusValue(status: unknown): boolean {
  if (typeof status !== 'string') return false;
  const normalized = status.trim().toLowerCase();
  if (!normalized) return false;
  return SENT_STATUS_VALUES.has(normalized);
}

export function sanitizeSentAt(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (PLACEHOLDER_SENT_VALUES.has(trimmed.toLowerCase())) return '';
  const parsed = parseFlexibleDate(trimmed);
  if (!parsed || parsed.getFullYear() < 2000) return '';
  return trimmed;
}

export function getSentDate(item: TaxPayer): Date | null {
  if (item.status !== 'sent') return null;
  const cleanSentAt = sanitizeSentAt(item.sent_at);
  if (!cleanSentAt) return null;
  return parseFlexibleDate(cleanSentAt);
}

export function isSameMonthYear(date: Date | null, year: number, monthIndex: number): boolean {
  if (!date) return false;
  return date.getFullYear() === year && date.getMonth() === monthIndex;
}

export function isSentInMonth(item: TaxPayer, year: number, monthIndex: number): boolean {
  return item.status === 'sent' && isSameMonthYear(getSentDate(item), year, monthIndex);
}

export function isDueInMonth(item: TaxPayer, year: number, monthIndex: number): boolean {
  return isSameMonthYear(parseFlexibleDate(item.jatuh_tempo), year, monthIndex);
}

export function getAvailableReportYears(allData: TaxPayer[]): number[] {
  const nowYear = new Date().getFullYear();
  const yearSet = new Set<number>([nowYear, nowYear - 1, 2024, 2025, 2026, 2027]);
  allData.forEach(item => {
    const sentDt = getSentDate(item);
    if (sentDt) yearSet.add(sentDt.getFullYear());
  });
  return Array.from(yearSet).sort((a, b) => b - a);
}
