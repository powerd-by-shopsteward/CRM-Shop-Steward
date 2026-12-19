import { supabase } from './supabase';

export type RestaurantPlan = 'FREE' | 'MONTHLY' | 'YEARLY';

export type RestaurantCrmStage =
  | 'NEW'
  | 'ONBOARDED'
  | 'ACTIVE'
  | 'FOLLOW_UP'
  | 'AT_RISK'
  | 'CHURNED';

export type RestaurantQuickFilter =
  | 'all'
  | 'active_paid'
  | 'expiring_7d'
  | 'near_free_limit'
  | 'followup_due';

export type RestaurantSortOption =
  | 'recently_synced'
  | 'newest_signup'
  | 'most_invoices'
  | 'expiring_soon'
  | 'followup_date';

export interface ShopStewardRestaurant {
  // Read-only auto-synced columns
  user_id: string;
  tenant_id: string | null;
  email: string | null;
  restaurant_name: string | null;
  owner_name: string | null;
  gst_number: string | null;
  gst_percent: number | null;
  address: string | null;
  upi_id: string | null;
  plan: string | null;
  subscription_status: string | null;
  free_invoices_used: number;
  total_invoices: number;
  subscription_started_at: string | null;
  subscription_expires_at: string | null;
  signed_up_at: string | null;
  last_synced_at: string | null;
  // Editable manual CRM columns
  crm_stage: RestaurantCrmStage;
  notes: string;
  follow_up_date: string | null; // YYYY-MM-DD
  assigned_to: string;
}

export interface UpdateRestaurantCrmInput {
  crm_stage: RestaurantCrmStage;
  follow_up_date: string | null;
  assigned_to: string;
  notes: string;
}

export interface RestaurantStageMeta {
  value: RestaurantCrmStage;
  label: string;
  badgeClass: string;
}

export const RESTAURANT_CRM_STAGES: readonly RestaurantStageMeta[] = [
  {
    value: 'NEW',
    label: 'New',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  {
    value: 'ONBOARDED',
    label: 'Onboarded',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    value: 'ACTIVE',
    label: 'Active',
    badgeClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  },
  {
    value: 'FOLLOW_UP',
    label: 'Follow-up',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    value: 'AT_RISK',
    label: 'At Risk',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  {
    value: 'CHURNED',
    label: 'Churned',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
] as const;

export const RESTAURANT_STAGE_MAP: Record<RestaurantCrmStage, RestaurantStageMeta> =
  RESTAURANT_CRM_STAGES.reduce(
    (acc, item) => {
      acc[item.value] = item;
      return acc;
    },
    {} as Record<RestaurantCrmStage, RestaurantStageMeta>,
  );

export const FREE_INVOICE_LIMIT = 30;
export const FREE_INVOICE_NEAR_LIMIT = 25;

const VALID_STAGES = new Set<string>(RESTAURANT_CRM_STAGES.map((s) => s.value));

function normalizeStage(raw: unknown): RestaurantCrmStage {
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase();
    if (VALID_STAGES.has(upper)) {
      return upper as RestaurantCrmStage;
    }
  }
  return 'NEW';
}

function toNumberOrNull(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function toInt(raw: unknown): number {
  const num = Number(raw);
  return Number.isFinite(num) ? Math.max(0, Math.floor(num)) : 0;
}

function toStringOrNull(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function mapRestaurantRow(row: Record<string, unknown>): ShopStewardRestaurant {
  return {
    user_id: String(row.user_id ?? ''),
    tenant_id: toStringOrNull(row.tenant_id),
    email: toStringOrNull(row.email),
    restaurant_name: toStringOrNull(row.restaurant_name),
    owner_name: toStringOrNull(row.owner_name),
    gst_number: toStringOrNull(row.gst_number),
    gst_percent: toNumberOrNull(row.gst_percent),
    address: toStringOrNull(row.address),
    upi_id: toStringOrNull(row.upi_id),
    plan: toStringOrNull(row.plan)?.toUpperCase() ?? null,
    subscription_status: toStringOrNull(row.subscription_status)?.toUpperCase() ?? null,
    free_invoices_used: toInt(row.free_invoices_used),
    total_invoices: toInt(row.total_invoices),
    subscription_started_at: toStringOrNull(row.subscription_started_at),
    subscription_expires_at: toStringOrNull(row.subscription_expires_at),
    signed_up_at: toStringOrNull(row.signed_up_at),
    last_synced_at: toStringOrNull(row.last_synced_at),
    crm_stage: normalizeStage(row.crm_stage),
    notes: typeof row.notes === 'string' ? row.notes : '',
    follow_up_date: toStringOrNull(row.follow_up_date),
    assigned_to: typeof row.assigned_to === 'string' ? row.assigned_to : '',
  };
}

export class RestaurantError extends Error {
  code: 'NO_CLIENT' | 'PERMISSION_DENIED' | 'MISSING_TABLE' | 'REQUEST_FAILED';

  constructor(
    code: 'NO_CLIENT' | 'PERMISSION_DENIED' | 'MISSING_TABLE' | 'REQUEST_FAILED',
    message: string,
  ) {
    super(message);
    this.name = 'RestaurantError';
    this.code = code;
  }
}

function classifySupabaseError(error: { code?: string; message?: string }): RestaurantError {
  const code = error.code ?? '';
  const message = error.message ?? 'Unexpected Supabase error.';
  if (code === '42501' || /permission denied|row-level security/i.test(message)) {
    return new RestaurantError(
      'PERMISSION_DENIED',
      'Access denied by Supabase permissions or Row Level Security (RLS) on public.shop_steward_restaurants. Verify your signed-in role has SELECT and UPDATE policies.',
    );
  }
  if (code === '42P01' || code === 'PGRST205' || /does not exist|schema cache/i.test(message)) {
    return new RestaurantError(
      'MISSING_TABLE',
      'Table public.shop_steward_restaurants was not found in your connected Supabase project.',
    );
  }
  return new RestaurantError('REQUEST_FAILED', message);
}

export async function fetchRestaurants(): Promise<ShopStewardRestaurant[]> {
  if (!supabase) {
    throw new RestaurantError('NO_CLIENT', 'Supabase is not configured in this environment.');
  }

  const { data, error } = await supabase
    .from('shop_steward_restaurants')
    .select('*')
    .order('last_synced_at', { ascending: false, nullsFirst: false });

  if (error) {
    throw classifySupabaseError(error);
  }

  return (data ?? []).map((row) => mapRestaurantRow(row as Record<string, unknown>));
}

/**
 * Strictly updates only the four editable CRM columns.
 * Auto-synced billing/profile columns are never sent in this query.
 */
export async function updateRestaurantCrm(
  userId: string,
  input: UpdateRestaurantCrmInput,
): Promise<ShopStewardRestaurant> {
  if (!supabase) {
    throw new RestaurantError('NO_CLIENT', 'Supabase is not configured in this environment.');
  }
  const cleanUserId = userId.trim();
  if (!cleanUserId) {
    throw new RestaurantError('REQUEST_FAILED', 'Missing restaurant user ID.');
  }

  const payload = {
    crm_stage: input.crm_stage,
    follow_up_date: input.follow_up_date && /^\d{4}-\d{2}-\d{2}$/.test(input.follow_up_date)
      ? input.follow_up_date
      : null,
    assigned_to: input.assigned_to.trim(),
    notes: input.notes,
  };

  const { data, error } = await supabase
    .from('shop_steward_restaurants')
    .update(payload)
    .eq('user_id', cleanUserId)
    .select('*')
    .single();

  if (error) {
    throw classifySupabaseError(error);
  }

  return mapRestaurantRow(data as Record<string, unknown>);
}

export function getNormalizedPlan(row: ShopStewardRestaurant): RestaurantPlan | 'OTHER' {
  const plan = (row.plan ?? 'FREE').trim().toUpperCase();
  if (plan === 'FREE') return 'FREE';
  if (plan === 'MONTHLY') return 'MONTHLY';
  if (plan === 'YEARLY') return 'YEARLY';
  return 'OTHER';
}

export function getPlanDisplayLabel(row: ShopStewardRestaurant): string {
  const plan = (row.plan ?? '').trim().toUpperCase();
  if (!plan) return '—';
  if (plan === 'FREE') return 'FREE';
  if (plan === 'MONTHLY') return 'MONTHLY ₹59';
  if (plan === 'YEARLY') return 'YEARLY ₹609';
  return plan;
}

export function isPaidPlan(row: ShopStewardRestaurant): boolean {
  const plan = getNormalizedPlan(row);
  return plan === 'MONTHLY' || plan === 'YEARLY';
}

export interface RestaurantExpiryInfo {
  isPaid: boolean;
  isActivePaid: boolean;
  isExpired: boolean;
  isExpiringSoon: boolean; // paid & expires in 0..7 days
  daysLeft: number | null;
  statusLabel: string;
  tone: 'emerald' | 'amber' | 'red' | 'slate';
}

export function getRestaurantExpiryInfo(row: ShopStewardRestaurant): RestaurantExpiryInfo {
  const paid = isPaidPlan(row);
  const subStatus = (row.subscription_status ?? '').trim().toUpperCase();

  if (!paid) {
    const expired = subStatus === 'EXPIRED';
    return {
      isPaid: false,
      isActivePaid: false,
      isExpired: expired,
      isExpiringSoon: false,
      daysLeft: null,
      statusLabel: expired ? 'Expired' : subStatus || 'FREE',
      tone: expired ? 'red' : 'slate',
    };
  }

  if (!row.subscription_expires_at) {
    const expired = subStatus === 'EXPIRED';
    return {
      isPaid: true,
      isActivePaid: false,
      isExpired: expired,
      isExpiringSoon: false,
      daysLeft: null,
      statusLabel: expired ? 'Expired' : subStatus || 'Active',
      tone: expired ? 'red' : 'emerald',
    };
  }

  const expiryTime = new Date(row.subscription_expires_at).getTime();
  if (Number.isNaN(expiryTime)) {
    return {
      isPaid: true,
      isActivePaid: false,
      isExpired: false,
      isExpiringSoon: false,
      daysLeft: null,
      statusLabel: subStatus || '—',
      tone: 'slate',
    };
  }

  const msDiff = expiryTime - Date.now();
  const daysLeft = Math.ceil(msDiff / 86400000);

  if (msDiff <= 0 || subStatus === 'EXPIRED') {
    const daysAgo = Math.max(0, Math.floor(Math.abs(msDiff) / 86400000));
    return {
      isPaid: true,
      isActivePaid: false,
      isExpired: true,
      isExpiringSoon: false,
      daysLeft,
      statusLabel: daysAgo > 0 ? `Expired ${daysAgo}d ago` : 'Expired',
      tone: 'red',
    };
  }

  if (daysLeft <= 7) {
    return {
      isPaid: true,
      isActivePaid: true,
      isExpired: false,
      isExpiringSoon: true,
      daysLeft,
      statusLabel: daysLeft <= 1 ? 'Expires today' : `${daysLeft}d left`,
      tone: 'amber',
    };
  }

  return {
    isPaid: true,
    isActivePaid: true,
    isExpired: false,
    isExpiringSoon: false,
    daysLeft,
    statusLabel: `${daysLeft}d left`,
    tone: 'emerald',
  };
}

export function isNearFreeLimit(row: ShopStewardRestaurant): boolean {
  return (row.plan ?? '').trim().toUpperCase() === 'FREE' && row.free_invoices_used >= FREE_INVOICE_NEAR_LIMIT;
}

export function getFollowUpState(
  dateStr: string | null,
  todayStr: string,
): 'none' | 'overdue' | 'today' | 'upcoming' {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return 'none';
  if (dateStr < todayStr) return 'overdue';
  if (dateStr === todayStr) return 'today';
  return 'upcoming';
}

export function isFollowUpDue(row: ShopStewardRestaurant, todayStr: string): boolean {
  const state = getFollowUpState(row.follow_up_date, todayStr);
  return state === 'overdue' || state === 'today';
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return '—';
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '—';
  const diffSec = Math.round((Date.now() - time) / 1000);
  if (diffSec < 0) return 'Just now';
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo ago`;
  return `${Math.floor(diffMonths / 12)}y ago`;
}

export function formatTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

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

export function buildRestaurantsCsv(rows: ShopStewardRestaurant[]): string {
  const headers = [
    'User ID',
    'Tenant ID',
    'Restaurant Name',
    'Owner Name',
    'Email',
    'GST Number',
    'GST %',
    'UPI ID',
    'Address',
    'Plan',
    'Subscription Status',
    'Days Left',
    'Free Invoices Used',
    'Total Invoices',
    'Subscription Started At',
    'Subscription Expires At',
    'Signed Up At',
    'Last Synced At',
    'CRM Stage',
    'Follow-up Date',
    'Assigned To',
    'Notes',
  ];

  const csvRows = rows.map((r) => {
    const expiry = getRestaurantExpiryInfo(r);
    return [
      escapeCsvField(r.user_id),
      escapeCsvField(r.tenant_id ?? ''),
      escapeCsvField(r.restaurant_name ?? ''),
      escapeCsvField(r.owner_name ?? ''),
      escapeCsvField(r.email ?? ''),
      escapeCsvField(r.gst_number ?? ''),
      escapeCsvField(r.gst_percent ?? ''),
      escapeCsvField(r.upi_id ?? ''),
      escapeCsvField(r.address ?? ''),
      escapeCsvField(getPlanDisplayLabel(r)),
      escapeCsvField(r.subscription_status ?? ''),
      escapeCsvField(expiry.daysLeft !== null ? expiry.daysLeft : ''),
      escapeCsvField(r.free_invoices_used),
      escapeCsvField(r.total_invoices),
      escapeCsvField(r.subscription_started_at ?? ''),
      escapeCsvField(r.subscription_expires_at ?? ''),
      escapeCsvField(r.signed_up_at ?? ''),
      escapeCsvField(r.last_synced_at ?? ''),
      escapeCsvField(r.crm_stage),
      escapeCsvField(r.follow_up_date ?? ''),
      escapeCsvField(r.assigned_to),
      escapeCsvField(r.notes),
    ];
  });

  return [headers.join(','), ...csvRows.map((r) => r.join(','))].join('\r\n');
}

export const RESTAURANT_MONTHLY_PRICE = 59;
export const RESTAURANT_YEARLY_PRICE = 609;

export function getRestaurantMonthlyRevenue(row: ShopStewardRestaurant): number {
  const expiry = getRestaurantExpiryInfo(row);
  if (!expiry.isActivePaid) return 0;
  const plan = getNormalizedPlan(row);
  if (plan === 'MONTHLY') return RESTAURANT_MONTHLY_PRICE;
  if (plan === 'YEARLY') return RESTAURANT_YEARLY_PRICE / 12;
  return 0;
}

export function getRestaurantsMrr(rows: ShopStewardRestaurant[]): number {
  let sum = 0;
  for (const row of rows) {
    sum += getRestaurantMonthlyRevenue(row);
  }
  return sum;
}

export function isRestaurantUrgent(row: ShopStewardRestaurant, todayStr: string): boolean {
  const expiry = getRestaurantExpiryInfo(row);
  if (expiry.isExpired || expiry.isExpiringSoon) return true;
  if (isNearFreeLimit(row)) return true;
  if (isFollowUpDue(row, todayStr)) return true;
  return false;
}

export type RestaurantEmailTemplateId =
  | 'near_limit'
  | 'expiring_soon'
  | 'expired'
  | 'welcome'
  | 'general';

export interface RestaurantEmailTemplate {
  id: RestaurantEmailTemplateId;
  title: string;
  subject: string;
  body: string;
}

export const RESTAURANT_EMAIL_TEMPLATES: readonly RestaurantEmailTemplate[] = [
  {
    id: 'near_limit',
    title: 'Free limit nearly reached (25+/30)',
    subject: 'Upgrade {{restaurant_name}} to keep creating invoices',
    body: 'Hi {{owner_name}},\n\nYou have used {{free_invoices_used}} of your 30 free invoices on Shop Steward Restaurant for {{restaurant_name}}.\n\nTo avoid any interruption in billing, upgrade anytime:\n- Monthly: ₹59 / month\n- Yearly: ₹609 / year (best value)\n\nReply to this email if you need any help activating your plan.\n\nWarm regards,\nShopSteward',
  },
  {
    id: 'expiring_soon',
    title: 'Plan expiring soon',
    subject: 'Reminder: {{restaurant_name}} plan expires on {{expiry_date}}',
    body: 'Hi {{owner_name}},\n\nYour {{plan}} plan for {{restaurant_name}} is expiring on {{expiry_date}} ({{days_left}}).\n\nPlease renew before expiry so your billing continues smoothly without any pause.\n\nRenewal options:\n- Monthly: ₹59 / month\n- Yearly: ₹609 / year\n\nReply here whenever you are ready or need assistance.\n\nWarm regards,\nShopSteward',
  },
  {
    id: 'expired',
    title: 'Subscription expired',
    subject: 'Reactivate {{restaurant_name}} on Shop Steward Restaurant',
    body: 'Hi {{owner_name}},\n\nYour {{plan}} subscription for {{restaurant_name}} ended on {{expiry_date}}.\n\nTo resume unlimited invoicing right away, you can reactivate anytime:\n- Monthly: ₹59 / month\n- Yearly: ₹609 / year\n\nReply to this email if you would like us to help you get back up and running.\n\nWarm regards,\nShopSteward',
  },
  {
    id: 'welcome',
    title: 'Welcome & onboarding',
    subject: 'Welcome to Shop Steward Restaurant, {{owner_name}}',
    body: 'Hi {{owner_name}},\n\nWelcome aboard! We saw {{restaurant_name}} joined Shop Steward Restaurant.\n\nYou start with 30 free invoices to test everything smoothly. If you need help setting up GST, UPI, menu items, or printing, simply reply to this email.\n\nWarm regards,\nShopSteward',
  },
  {
    id: 'general',
    title: 'General check-in',
    subject: 'Checking in on {{restaurant_name}} — ShopSteward',
    body: 'Hi {{owner_name}},\n\nChecking in to see how Shop Steward Restaurant is working for {{restaurant_name}} ({{total_invoices}} invoices created so far).\n\nLet us know if you need any help or have feedback for us.\n\nWarm regards,\nShopSteward',
  },
] as const;

export function getRecommendedRestaurantTemplate(
  row: ShopStewardRestaurant,
): RestaurantEmailTemplate {
  const expiry = getRestaurantExpiryInfo(row);
  if (expiry.isExpired) {
    return RESTAURANT_EMAIL_TEMPLATES.find((t) => t.id === 'expired')!;
  }
  if (expiry.isExpiringSoon) {
    return RESTAURANT_EMAIL_TEMPLATES.find((t) => t.id === 'expiring_soon')!;
  }
  if (isNearFreeLimit(row)) {
    return RESTAURANT_EMAIL_TEMPLATES.find((t) => t.id === 'near_limit')!;
  }
  if (row.crm_stage === 'NEW') {
    return RESTAURANT_EMAIL_TEMPLATES.find((t) => t.id === 'welcome')!;
  }
  return RESTAURANT_EMAIL_TEMPLATES.find((t) => t.id === 'general')!;
}

export function renderRestaurantTemplate(templateText: string, row: ShopStewardRestaurant): string {
  const expiry = getRestaurantExpiryInfo(row);
  const expiryDate = row.subscription_expires_at
    ? new Intl.DateTimeFormat('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date(row.subscription_expires_at))
    : 'upcoming date';
  const daysLeft =
    expiry.daysLeft !== null
      ? expiry.isExpired
        ? expiry.statusLabel
        : expiry.daysLeft <= 1
          ? 'today'
          : `${expiry.daysLeft} days left`
      : 'soon';

  const replacements: Record<string, string> = {
    '{{restaurant_name}}': row.restaurant_name ?? 'your restaurant',
    '{{owner_name}}': row.owner_name ?? 'there',
    '{{plan}}': getPlanDisplayLabel(row),
    '{{expiry_date}}': expiryDate,
    '{{days_left}}': daysLeft,
    '{{free_invoices_used}}': String(row.free_invoices_used),
    '{{total_invoices}}': String(row.total_invoices),
  };

  let out = templateText;
  for (const [token, value] of Object.entries(replacements)) {
    out = out.split(token).join(value);
  }
  return out;
}

