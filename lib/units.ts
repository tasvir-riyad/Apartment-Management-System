export const BENGALI_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

export const EN_MONTHS_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const SERIAL_FLAT_ORDER = [
  'A1',
  'A2',
  'SHOP',
  'B1',
  'B2',
  'B3',
  'C1',
  'C2',
  'C3',
  'C4',
  'D1',
  'D2',
  'D3',
  'E1',
  'E2-E3',
  'F1',
  'F2',
  'F3',
  'G1',
  'G2',
  'G3',
];

export function isShopUnit(flat?: { type?: string | null; code?: string | null } | null): boolean {
  if (!flat) return false;
  return flat.type === 'SHOP' || flat.code === 'SHOP';
}

export function formatUnitLabel(
  flat?: { type?: string | null; code?: string | null } | null,
  lang: 'bn' | 'en' = 'bn'
): string {
  if (!flat) return '';
  if (isShopUnit(flat)) {
    return lang === 'bn' ? 'দোকান (নিচতলা)' : 'Shop (Ground Floor)';
  }
  return lang === 'bn' ? `ফ্ল্যাট ${flat.code || ''}` : `Flat ${flat.code || ''}`;
}

export function formatUnitShort(
  flat?: { type?: string | null; code?: string | null } | null,
  lang: 'bn' | 'en' = 'bn'
): string {
  if (!flat) return '';
  if (isShopUnit(flat)) {
    return lang === 'bn' ? 'দোকান' : 'Shop';
  }
  return flat.code || '';
}

export function sortFlatsSerially<T extends { code: string }>(flats: T[]): T[] {
  return [...flats].sort((a, b) => {
    const idxA = SERIAL_FLAT_ORDER.indexOf(a.code);
    const idxB = SERIAL_FLAT_ORDER.indexOf(b.code);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.code.localeCompare(b.code);
  });
}

export function toEnglishDigits(str: string): string {
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return str.replace(/[০-৯]/g, (d) => String(bn.indexOf(d)));
}

export function normalizeWhatsAppPhone(phone?: string | null): string {
  if (!phone) return '';
  const ascii = toEnglishDigits(phone).replace(/^O/i, '0');
  const digits = ascii.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('8800')) return '880' + digits.slice(4);
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('0')) return '88' + digits;
  if (digits.length === 10) return '880' + digits;
  return digits;
}

export function formatLocalPhone(phone?: string | null): string {
  if (!phone) return '';
  return toEnglishDigits(phone).trim();
}

export function formatMonthLabelBn(monthStr?: string | null): string {
  if (!monthStr || !monthStr.includes('-')) return monthStr || '';
  const [y, m] = monthStr.split('-');
  const mIdx = parseInt(m, 10) - 1;
  const bnMonth = BENGALI_MONTHS[mIdx] || m;
  return `${bnMonth} ${y}`;
}

export interface MonthInfo {
  monthStr: string;
  monthIdx: number;
  monthNameBn: string;
  monthAbbrEn: string;
  year: number;
  labelBn: string;
}

/**
 * Given a YYYY-MM string or a Bengali month name + optional year,
 * returns the calendar month strictly 1 month before (rolling Jan -> prev year Dec).
 */
export function getPreviousMonthInfo(monthInput?: string | null, fallbackYear?: number): MonthInfo {
  const now = new Date();
  let year = fallbackYear || now.getFullYear();
  let monthIdx = now.getMonth();

  if (monthInput) {
    const trimmed = monthInput.trim();
    if (/^\d{4}-\d{1,2}$/.test(trimmed)) {
      const [yStr, mStr] = trimmed.split('-');
      year = parseInt(yStr, 10) || year;
      const mNum = parseInt(mStr, 10);
      if (mNum >= 1 && mNum <= 12) monthIdx = mNum - 1;
    } else {
      const parts = trimmed.split(/\s+/);
      const foundIdx = BENGALI_MONTHS.indexOf(parts[0]);
      if (foundIdx !== -1) monthIdx = foundIdx;
      if (parts[1] && /^\d{4}$/.test(parts[1])) {
        year = parseInt(parts[1], 10);
      }
    }
  }

  let prevIdx = monthIdx - 1;
  let prevYear = year;
  if (prevIdx < 0) {
    prevIdx = 11;
    prevYear = year - 1;
  }

  const monthNameBn = BENGALI_MONTHS[prevIdx];
  const monthAbbrEn = EN_MONTHS_ABBR[prevIdx];
  const monthStr = `${prevYear}-${String(prevIdx + 1).padStart(2, '0')}`;

  return {
    monthStr,
    monthIdx: prevIdx,
    monthNameBn,
    monthAbbrEn,
    year: prevYear,
    labelBn: `${monthNameBn} ${prevYear}`,
  };
}

/**
 * Resolves the billing period label shown on invoices:
 * - Newly generated invoices (`billingPeriodShifted: true`) and undated ledger entries (`hasDate === false`)
 *   already store the intended billing month.
 * - Legacy dated invoices (`!billingPeriodShifted && hasDate !== false`) recorded the issue month (e.g. Dec 2026)
 *   as billingPeriod, so shift 1 month back to show the billed month (e.g. Nov 2026) while keeping the date unchanged.
 */
export function resolveBillingPeriodBn(opts: {
  billingPeriod?: string | null;
  month?: string | null;
  hasDate?: boolean;
  billingPeriodShifted?: boolean;
}): { billingPeriod: string; monthStr: string } {
  const baseLabel = opts.billingPeriod || formatMonthLabelBn(opts.month) || '';
  const baseMonthStr = opts.month || '';

  if (opts.billingPeriodShifted || opts.hasDate === false) {
    return { billingPeriod: baseLabel, monthStr: baseMonthStr };
  }

  const input = baseMonthStr && /^\d{4}-\d{1,2}$/.test(baseMonthStr) ? baseMonthStr : baseLabel;
  if (!input) {
    return { billingPeriod: baseLabel, monthStr: baseMonthStr };
  }

  const prev = getPreviousMonthInfo(input);
  return { billingPeriod: prev.labelBn, monthStr: prev.monthStr };
}
