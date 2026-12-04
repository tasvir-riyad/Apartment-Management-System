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
