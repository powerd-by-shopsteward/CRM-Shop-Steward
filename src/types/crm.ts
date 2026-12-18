export type CustomerStatus =
  | 'new'
  | 'interested'
  | 'hold'
  | 'advance'
  | 'confirmed'
  | 'not_interested';

export type TemplateStage = 'general' | CustomerStatus;

export type SidebarFilter = 'all' | 'due_today' | CustomerStatus;

export type SortOption = 'newest' | 'oldest_call' | 'next_followup' | 'highest_advance';

export type ActivePage = 'customers' | 'templates';

export interface StatusMeta {
  value: CustomerStatus;
  label: string;
  textClass: string;
  shortLabel: string;
}

export const CUSTOMER_STATUSES: readonly StatusMeta[] = [
  { value: 'new', label: 'New', shortLabel: 'New', textClass: 'text-slate-700' },
  { value: 'interested', label: 'Interested', shortLabel: 'Interested', textClass: 'text-blue-700' },
  { value: 'hold', label: 'Hold', shortLabel: 'Hold', textClass: 'text-amber-700' },
  { value: 'advance', label: 'Advance', shortLabel: 'Advance', textClass: 'text-emerald-900' },
  { value: 'confirmed', label: 'Confirmed', shortLabel: 'Confirmed', textClass: 'text-emerald-700' },
  { value: 'not_interested', label: 'Not Interested', shortLabel: 'Not Interested', textClass: 'text-red-700' },
] as const;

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
  category: string;
  status: CustomerStatus;
  advance_amount: number;
  last_call_at: string | null;
  next_followup_at: string | null; // YYYY-MM-DD
  last_whatsapp_at: string | null;
  whatsapp_opt_out: boolean;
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
  category: string;
  status: CustomerStatus;
  advance_amount: number;
  initial_note?: string;
  last_call_at?: string | null;
  next_followup_at?: string | null;
}

export interface UpdateCustomerInput {
  phone_e164?: string;
  phone_display?: string;
  name?: string;
  category?: string;
  status?: CustomerStatus;
  advance_amount?: number;
  last_call_at?: string | null;
  next_followup_at?: string | null;
  last_whatsapp_at?: string | null;
  whatsapp_opt_out?: boolean;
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
