import type { Customer } from '../types/crm';

const INR_WHOLE = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const INR_DECIMAL = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return Number.isInteger(safe) ? INR_WHOLE.format(safe) : INR_DECIMAL.format(safe);
}

export function parseAdvanceAmount(raw: string): { valid: boolean; value: number } {
  const cleaned = raw.replace(/[,₹\s]/g, '').trim();
  if (!cleaned) return { valid: true, value: 0 };
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return { valid: false, value: 0 };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 999999999) {
    return { valid: false, value: 0 };
  }
  return { valid: true, value: Math.round(num * 100) / 100 };
}

export interface NormalizedPhone {
  e164: string;
  display: string;
  waDigits: string;
}

/**
 * Normalizes a manually typed phone number with +91 as the default country code.
 * Supports: "9876543210", "09876543210", "98765 43210", "+91 9876543210", "919876543210",
 * and explicit international numbers starting with "+" (7–15 digits total).
 */
export function normalizeIndianPhone(raw: string): NormalizedPhone | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasExplicitPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  if (!hasExplicitPlus) {
    // Strip leading trunk zero(s) for local 11-digit entries like 09876543210
    if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    // 10-digit Indian mobile/number -> prepend 91
    if (digits.length === 10) {
      digits = `91${digits}`;
    } else if (digits.length === 13 && digits.startsWith('091')) {
      digits = digits.slice(1);
    }
  }

  if (digits.length < 7 || digits.length > 15) {
    return null;
  }

  const e164 = `+${digits}`;
  let display = e164;

  if (digits.startsWith('91') && digits.length === 12) {
    const local = digits.slice(2);
    display = `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  } else {
    display = `+${digits.slice(0, digits.length - 10 > 0 ? digits.length - 10 : 2)} ${digits.slice(
      digits.length - 10 > 0 ? digits.length - 10 : 2,
    )}`.trim();
  }

  return { e164, display, waDigits: digits };
}

export function buildWhatsAppUrl(phoneE164: string, message: string): string {
  const digits = phoneE164.replace(/\D/g, '');
  if (!/^\d{7,15}$/.test(digits)) {
    return 'https://wa.me/';
  }
  const encoded = encodeURIComponent(message.trim());
  return encoded ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/${digits}`;
}

export function buildTelUrl(phoneE164: string): string {
  const digits = phoneE164.replace(/\D/g, '');
  if (!/^\d{7,15}$/.test(digits)) {
    return '#';
  }
  return `tel:+${digits}`;
}

export function formatShortDateTime(iso: string | null): string {
  if (!iso) return 'Not called';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not called';

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatFullDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function toLocalDateTimeInputValue(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function toLocalDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function getTodayDateString(): string {
  return toLocalDateString(new Date());
}

export function diffCalendarDays(fromDateStr: string, toDateStr: string): number {
  const [y1, m1, d1] = fromDateStr.split('-').map(Number);
  const [y2, m2, d2] = toDateStr.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / 86400000);
}

const FOLLOWUP_CADENCE_DAYS: Record<Customer['status'], readonly number[]> = {
  new: [1, 3, 7, 14],
  interested: [2, 4, 7, 14],
  advance: [3, 3, 7],
  hold: [7, 14],
  confirmed: [],
  not_interested: [],
};

/**
 * Computes the next follow-up date using a progressive stage-based sales cadence
 * (1-3-7-14 for New, 2-4-7-14 for Interested, 3-3-7 for Advance, 7-14 for Hold;
 * none automatically for Confirmed or Not Interested).
 * Only advances to a longer interval when the previous call was on an earlier day,
 * so repeated same-day edits do not skip steps.
 */
export function computeRecommendedNextCall(params: {
  status: Customer['status'];
  callAtIso: string;
  prevLastCallAt?: string | null;
  prevNextFollowupAt?: string | null;
}): { date: string; days: number } | null {
  const steps = FOLLOWUP_CADENCE_DAYS[params.status];
  if (!steps || steps.length === 0) return null;

  const callDate = new Date(params.callAtIso);
  if (Number.isNaN(callDate.getTime())) return null;
  const callDateStr = toLocalDateString(callDate);

  let days = steps[0];

  if (params.prevLastCallAt && params.prevNextFollowupAt) {
    const prevDate = new Date(params.prevLastCallAt);
    if (!Number.isNaN(prevDate.getTime())) {
      const prevDateStr = toLocalDateString(prevDate);
      if (prevDateStr < callDateStr) {
        const prevGap = diffCalendarDays(prevDateStr, params.prevNextFollowupAt);
        const nextStep = steps.find((s) => s > prevGap);
        days = nextStep ?? steps[steps.length - 1];
      }
    }
  }

  const target = new Date(callDate.getFullYear(), callDate.getMonth(), callDate.getDate());
  target.setDate(target.getDate() + days);
  return { date: toLocalDateString(target), days };
}

export function formatNextCallDisplay(dateStr: string | null): {
  primary: string;
  hint: string | null;
  state: 'none' | 'overdue' | 'today' | 'upcoming';
} {
  if (!dateStr) return { primary: 'Set date', hint: null, state: 'none' };
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((p) => Number.isNaN(p))) {
    return { primary: 'Set date', hint: null, state: 'none' };
  }
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  const short = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
  }).format(date);

  const today = getTodayDateString();
  const diff = diffCalendarDays(today, dateStr);

  if (diff < 0) {
    return {
      primary: short,
      hint: `${Math.abs(diff)}d overdue`,
      state: 'overdue',
    };
  }
  if (diff === 0) {
    return { primary: 'Today', hint: short, state: 'today' };
  }
  if (diff === 1) {
    return { primary: short, hint: 'Tomorrow', state: 'upcoming' };
  }
  return { primary: short, hint: `in ${diff} days`, state: 'upcoming' };
}

export function isCustomerDueToday(customer: Customer): boolean {
  if (!customer.next_followup_at) return false;
  if (customer.status === 'confirmed' || customer.status === 'not_interested') return false;
  return customer.next_followup_at <= getTodayDateString();
}

export function isValidEmail(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 254) return false;
  if (/[\r\n?&#/\\]/.test(trimmed)) return false;
  return /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/.test(trimmed);
}

export function sanitizeEmailHeader(raw: string): string {
  return raw.replace(/[\r\n]+/g, ' ').trim();
}

export function buildMailtoUrl(email: string, subject: string, body: string): string {
  const cleanEmail = email.trim();
  if (!isValidEmail(cleanEmail)) return '#';
  const cleanSubject = sanitizeEmailHeader(subject);
  const cleanBody = body.trim();
  const parts: string[] = [];
  if (cleanSubject) parts.push(`subject=${encodeURIComponent(cleanSubject)}`);
  if (cleanBody) parts.push(`body=${encodeURIComponent(cleanBody)}`);
  return parts.length > 0 ? `mailto:${cleanEmail}?${parts.join('&')}` : `mailto:${cleanEmail}`;
}

export function buildGmailComposeUrl(email: string, subject: string, body: string): string {
  const cleanEmail = email.trim();
  if (!isValidEmail(cleanEmail)) return '#';
  const parts = [
    'view=cm',
    'fs=1',
    `to=${encodeURIComponent(cleanEmail)}`,
  ];
  const cleanSubject = sanitizeEmailHeader(subject);
  const cleanBody = body.trim();
  if (cleanSubject) parts.push(`su=${encodeURIComponent(cleanSubject)}`);
  if (cleanBody) parts.push(`body=${encodeURIComponent(cleanBody)}`);
  return `https://mail.google.com/mail/?${parts.join('&')}`;
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [year, month, day] = dateStr.split('-').map(Number);
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((p) => Number.isNaN(p))) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + Math.max(0, Math.round(days)));
    return toLocalDateString(fallback);
  }
  const date = new Date(parts[0], parts[1] - 1, parts[2] + Math.round(days));
  return toLocalDateString(date);
}

export function formatCalendarDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((p) => Number.isNaN(p))) return '—';
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function parseSubscriptionDays(raw: string): { valid: boolean; value: number } {
  const cleaned = raw.trim();
  if (!/^\d+$/.test(cleaned)) return { valid: false, value: 0 };
  const num = Number(cleaned);
  if (!Number.isSafeInteger(num) || num < 1 || num > 3650) {
    return { valid: false, value: 0 };
  }
  return { valid: true, value: num };
}

export interface SubscriptionStatusInfo {
  state: 'none' | 'active' | 'renewing_soon' | 'expired';
  daysLeft: number | null;
  dayNumber: number | null;
  totalDays: number;
  primary: string;
  hint: string | null;
}

export function getSubscriptionStatus(customer: Customer): SubscriptionStatusInfo {
  if (!customer.subscription_renews_at) {
    return {
      state: 'none',
      daysLeft: null,
      dayNumber: null,
      totalDays: customer.subscription_days || 0,
      primary: 'No plan',
      hint: null,
    };
  }

  const today = getTodayDateString();
  const daysLeft = diffCalendarDays(today, customer.subscription_renews_at);
  const totalDays =
    customer.subscription_days > 0
      ? customer.subscription_days
      : customer.subscription_start_at
        ? Math.max(1, diffCalendarDays(customer.subscription_start_at, customer.subscription_renews_at))
        : 0;

  let dayNumber: number | null = null;
  let startsInFuture = false;
  if (customer.subscription_start_at && totalDays > 0) {
    const elapsed = diffCalendarDays(customer.subscription_start_at, today) + 1;
    if (elapsed < 1) {
      startsInFuture = true;
    } else {
      dayNumber = Math.min(elapsed, totalDays);
    }
  }

  if (daysLeft < 0) {
    return {
      state: 'expired',
      daysLeft,
      dayNumber: null,
      totalDays,
      primary: 'Expired',
      hint: `${Math.abs(daysLeft)}d ago`,
    };
  }

  if (daysLeft === 0) {
    return {
      state: 'renewing_soon',
      daysLeft: 0,
      dayNumber: totalDays > 0 ? totalDays : dayNumber,
      totalDays,
      primary: 'Renews today',
      hint: 'Renew soon',
    };
  }

  if (daysLeft <= 7) {
    return {
      state: 'renewing_soon',
      daysLeft,
      dayNumber,
      totalDays,
      primary: `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`,
      hint: 'Renew soon',
    };
  }

  return {
    state: 'active',
    daysLeft,
    dayNumber,
    totalDays,
    primary: `${daysLeft} days left`,
    hint: startsInFuture
      ? `Starts ${formatCalendarDate(customer.subscription_start_at)}`
      : dayNumber !== null && totalDays > 0
        ? `Day ${dayNumber} of ${totalDays}`
        : null,
  };
}

/**
 * Escapes a single CSV field and neutralizes spreadsheet formula injection.
 */
function escapeCsvField(raw: string | number | null | undefined): string {
  let str = raw === null || raw === undefined ? '' : String(raw);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCustomersCsv(customers: Customer[]): string {
  const headers = [
    'Phone',
    'Name',
    'Email',
    'Category',
    'Status',
    'Advance (INR)',
    'Last Call',
    'Next Follow-up',
    'Last WhatsApp',
    'Notes Count',
    'Latest Note',
    'Created At',
  ];

  const rows = customers.map((c) => [
    escapeCsvField(c.phone_display),
    escapeCsvField(c.name),
    escapeCsvField(c.email),
    escapeCsvField(c.category),
    escapeCsvField(c.status),
    escapeCsvField(c.advance_amount),
    escapeCsvField(c.last_call_at ? formatFullDateTime(c.last_call_at) : ''),
    escapeCsvField(c.next_followup_at ?? ''),
    escapeCsvField(c.last_whatsapp_at ? formatFullDateTime(c.last_whatsapp_at) : ''),
    escapeCsvField(c.notes_count),
    escapeCsvField(c.latest_note ?? ''),
    escapeCsvField(formatFullDateTime(c.created_at)),
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function buildPayingCustomersCsv(customers: Customer[]): string {
  const headers = [
    'Phone',
    'Name',
    'Email',
    'Category',
    'Advance (INR)',
    'Plan Price (INR)',
    'Plan Days',
    'Start Date',
    'Renewal Date',
    'Subscription Status',
    'Delivered At',
    'Last Email',
    'Last WhatsApp',
    'Notes Count',
    'Latest Note',
    'Created At',
  ];

  const rows = customers.map((c) => {
    const sub = getSubscriptionStatus(c);
    const statusLabel = sub.hint ? `${sub.primary} (${sub.hint})` : sub.primary;
    return [
      escapeCsvField(c.phone_display),
      escapeCsvField(c.name),
      escapeCsvField(c.email),
      escapeCsvField(c.category),
      escapeCsvField(c.advance_amount),
      escapeCsvField(c.subscription_price),
      escapeCsvField(c.subscription_days),
      escapeCsvField(c.subscription_start_at ?? ''),
      escapeCsvField(c.subscription_renews_at ?? ''),
      escapeCsvField(statusLabel),
      escapeCsvField(c.delivered_at ? formatFullDateTime(c.delivered_at) : ''),
      escapeCsvField(c.last_email_at ? formatFullDateTime(c.last_email_at) : ''),
      escapeCsvField(c.last_whatsapp_at ? formatFullDateTime(c.last_whatsapp_at) : ''),
      escapeCsvField(c.notes_count),
      escapeCsvField(c.latest_note ?? ''),
      escapeCsvField(formatFullDateTime(c.created_at)),
    ];
  });

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
