const AR_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const LAT_MONTHS = [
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

export function arabicDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getUTCDate()} ${AR_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function latinDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${LAT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/**
 * Arabic counts change shape at two, at ten, and again at eleven. "قبل 15
 * ساعات" is wrong; it has to be "قبل 15 ساعة", and "قبل 20 أيام" has to be
 * "قبل 20 يومًا".
 */
function arabicCount(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

export function relativeArabic(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return '';
  const diff = Date.now() - d;
  const hour = 3_600_000;
  const day = 24 * hour;
  if (diff < hour) return 'قبل قليل';
  if (diff < day) {
    const n = Math.max(1, Math.round(diff / hour));
    return `قبل ${arabicCount(n, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`;
  }
  if (diff < 2 * day) return 'أمس';
  if (diff < 30 * day) {
    const n = Math.round(diff / day);
    return `قبل ${arabicCount(n, 'يوم', 'يومين', 'أيام', 'يومًا')}`;
  }
  return arabicDate(iso);
}

export function minutesLabel(minutes?: number): string {
  if (!minutes || minutes < 1) return '';
  if (minutes === 1) return 'دقيقة قراءة';
  if (minutes === 2) return 'دقيقتان';
  if (minutes <= 10) return `${minutes} دقائق`;
  return `${minutes} دقيقة`;
}

/** Short form for metadata rows: "7 دقائق", not "7 دقيقة قراءة". */
export function minutesShort(minutes?: number): string {
  if (!minutes || minutes < 1) return '';
  return arabicCount(
    Math.round(minutes),
    'دقيقة',
    'دقيقتان',
    'دقائق',
    'دقيقة',
  );
}

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function clockTime(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function pct(value: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}
