export type CustomerStatus =
  | 'new'
  | 'interested'
  | 'hold'
  | 'advance'
  | 'confirmed'
  | 'not_interested';

export type LeadStatus = Exclude<CustomerStatus, 'confirmed'>;

export type TemplateStage = 'general' | CustomerStatus;

export type EmailTemplateStage =
  | 'general'
  | 'delivered'
  | 'renewal_soon'
  | 'expired'
  | 'renewed';

export type SidebarFilter = 'all' | 'due_today' | LeadStatus;

export type CustomerSubFilter = 'all' | 'active' | 'renewing_soon' | 'expired';

export type SortOption = 'newest' | 'oldest_call' | 'next_followup' | 'highest_advance';

export type CustomerSortOption = 'renewing_soon' | 'newest_delivered' | 'highest_price';

export type ActivePage = 'today' | 'leads' | 'customers' | 'restaurants' | 'templates';

export interface StatusMeta {
  value: CustomerStatus;
  label: string;
  shortLabel: string;
  textClass: string;
}

export const CUSTOMER_STATUSES: readonly StatusMeta[] = [
  { value: 'new', label: 'New', shortLabel: 'New', textClass: 'text-slate-700' },
  { value: 'interested', label: 'Interested', shortLabel: 'Interested', textClass: 'text-blue-700' },
  { value: 'hold', label: 'Hold', shortLabel: 'Hold', textClass: 'text-amber-700' },
  { value: 'advance', label: 'Advance', shortLabel: 'Advance', textClass: 'text-emerald-900' },
  { value: 'confirmed', label: 'Confirmed', shortLabel: 'Confirmed', textClass: 'text-emerald-700' },
  { value: 'not_interested', label: 'Not Interested', shortLabel: 'Not Interested', textClass: 'text-red-700' },
] as const;

export const LEAD_STATUSES: readonly StatusMeta[] = CUSTOMER_STATUSES.filter(
  (s) => s.value !== 'confirmed',
);

export const STATUS_MAP: Record<CustomerStatus, StatusMeta> = CUSTOMER_STATUSES.reduce(
  (acc, item) => {
    acc[item.value] = item;
    return acc;
  },
  {} as Record<CustomerStatus, StatusMeta>,
);

export const TEMPLATE_STAGES: readonly { value: TemplateStage; label: string }[] = [
  { value: 'general', label: 'General' },
  ...CUSTOMER_STATUSES.map((s) => ({ value: s.value as TemplateStage, label: s.label })),
];

export const EMAIL_TEMPLATE_STAGES: readonly { value: EmailTemplateStage; label: string }[] = [
  { value: 'general', label: 'General' },
  { value: 'delivered', label: 'Software delivered' },
  { value: 'renewal_soon', label: 'Renewal reminder' },
  { value: 'expired', label: 'Subscription expired' },
  { value: 'renewed', label: 'Renewal confirmed' },
];

export const SUBSCRIPTION_PRESETS: readonly { days: number; label: string; caption: string }[] = [
  { days: 30, label: '30 days', caption: 'Monthly' },
  { days: 90, label: '90 days', caption: 'Quarterly' },
  { days: 180, label: '180 days', caption: 'Half-yearly' },
  { days: 365, label: '365 days', caption: 'Yearly' },
] as const;

export interface CustomerNote {
  id: string;
  customer_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  phone_e164: string;
  phone_display: string;
  name: string;
  email: string;
  category: string;
  status: CustomerStatus;
  advance_amount: number;
  last_call_at: string | null;
  next_followup_at: string | null; // YYYY-MM-DD
  last_whatsapp_at: string | null;
  last_email_at: string | null;
  whatsapp_opt_out: boolean;
  delivered_at: string | null;
  subscription_price: number;
  subscription_days: number;
  subscription_start_at: string | null; // YYYY-MM-DD
  subscription_renews_at: string | null; // YYYY-MM-DD
  created_at: string;
  updated_at: string;
  notes_count: number;
  latest_note: string | null;
  latest_note_at: string | null;
}

export interface CreateCustomerInput {
  phone_e164: string;
  phone_display: string;
  name: string;
  email?: string;
  category: string;
  status: CustomerStatus;
  advance_amount: number;
  initial_note?: string;
  last_call_at?: string | null;
  next_followup_at?: string | null;
  delivered_at?: string | null;
  subscription_price?: number;
  subscription_days?: number;
  subscription_start_at?: string | null;
  subscription_renews_at?: string | null;
}

export interface UpdateCustomerInput {
  phone_e164?: string;
  phone_display?: string;
  name?: string;
  email?: string;
  category?: string;
  status?: CustomerStatus;
  advance_amount?: number;
  last_call_at?: string | null;
  next_followup_at?: string | null;
  last_whatsapp_at?: string | null;
  last_email_at?: string | null;
  whatsapp_opt_out?: boolean;
  delivered_at?: string | null;
  subscription_price?: number;
  subscription_days?: number;
  subscription_start_at?: string | null;
  subscription_renews_at?: string | null;
}

export interface WhatsAppTemplate {
  id: string;
  title: string;
  stage: TemplateStage;
  body: string;
  meta_template_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppLog {
  id: string;
  customer_id: string;
  channel: 'manual' | 'cloud_api';
  status: 'opened' | 'copied' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
  template_title: string;
  message_body: string;
  meta_message_id?: string | null;
  created_at: string;
}

export interface EmailTemplate {
  id: string;
  title: string;
  stage: EmailTemplateStage;
  subject: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface EmailLog {
  id: string;
  customer_id: string;
  channel: 'mail_app' | 'gmail' | 'copied';
  template_title: string;
  subject: string;
  message_body: string;
  created_at: string;
}
