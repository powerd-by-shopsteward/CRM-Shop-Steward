import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  CreateCustomerInput,
  Customer,
  CustomerNote,
  CustomerStatus,
  EmailLog,
  EmailTemplate,
  EmailTemplateStage,
  TemplateStage,
  UpdateCustomerInput,
  WhatsAppLog,
  WhatsAppTemplate,
} from '../types/crm';
import { STARTER_EMAIL_TEMPLATES, STARTER_TEMPLATES } from './defaultTemplates';

export class CrmError extends Error {
  code: 'DUPLICATE_PHONE' | 'MISSING_SCHEMA' | 'PERMISSION_DENIED' | 'VALIDATION' | 'UNKNOWN';

  constructor(
    message: string,
    code:
      | 'DUPLICATE_PHONE'
      | 'MISSING_SCHEMA'
      | 'PERMISSION_DENIED'
      | 'VALIDATION'
      | 'UNKNOWN' = 'UNKNOWN',
  ) {
    super(message);
    this.name = 'CrmError';
    this.code = code;
  }
}

export interface CrmRepository {
  mode: 'supabase' | 'local';
  listCustomers(): Promise<Customer[]>;
  createCustomer(input: CreateCustomerInput): Promise<Customer>;
  updateCustomer(id: string, patch: UpdateCustomerInput): Promise<Customer>;
  deleteCustomer(id: string): Promise<void>;
  listNotes(customerId: string): Promise<CustomerNote[]>;
  addNote(customerId: string, body: string): Promise<CustomerNote>;
  updateNote(noteId: string, body: string): Promise<CustomerNote>;
  deleteNote(noteId: string): Promise<void>;
  listTemplates(): Promise<WhatsAppTemplate[]>;
  createTemplate(input: {
    title: string;
    stage: TemplateStage;
    body: string;
  }): Promise<WhatsAppTemplate>;
  updateTemplate(
    id: string,
    patch: { title?: string; stage?: TemplateStage; body?: string },
  ): Promise<WhatsAppTemplate>;
  deleteTemplate(id: string): Promise<void>;
  listWhatsAppLogs(customerId: string): Promise<WhatsAppLog[]>;
  addWhatsAppLog(input: {
    customerId: string;
    status: 'opened' | 'copied';
    templateTitle: string;
    messageBody: string;
  }): Promise<WhatsAppLog>;
  listEmailTemplates(): Promise<EmailTemplate[]>;
  createEmailTemplate(input: {
    title: string;
    stage: EmailTemplateStage;
    subject: string;
    body: string;
  }): Promise<EmailTemplate>;
  updateEmailTemplate(
    id: string,
    patch: { title?: string; stage?: EmailTemplateStage; subject?: string; body?: string },
  ): Promise<EmailTemplate>;
  deleteEmailTemplate(id: string): Promise<void>;
  listEmailLogs(customerId: string): Promise<EmailLog[]>;
  addEmailLog(input: {
    customerId: string;
    channel: 'mail_app' | 'gmail' | 'copied';
    templateTitle: string;
    subject: string;
    messageBody: string;
  }): Promise<EmailLog>;
}

const VALID_STATUSES = new Set<CustomerStatus>([
  'new',
  'interested',
  'hold',
  'advance',
  'confirmed',
  'not_interested',
]);

const CUSTOMER_SELECT_COLUMNS =
  'id, phone_e164, phone_display, name, email, category, status, advance_amount, last_call_at, next_followup_at, last_whatsapp_at, last_email_at, whatsapp_opt_out, delivered_at, subscription_price, subscription_days, subscription_start_at, subscription_renews_at, created_at, updated_at';

function mapSupabaseError(err: { code?: string; message?: string } | null): CrmError {
  if (!err) return new CrmError('Something went wrong. Please try again.');
  if (err.code === '23505') {
    return new CrmError('This phone number is already in your list.', 'DUPLICATE_PHONE');
  }
  if (
    err.code === '42P01' ||
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205' ||
    (err.message &&
      (err.message.includes('schema cache') || err.message.includes('does not exist')))
  ) {
    return new CrmError(
      'Database schema needs an update. Run the SQL script in your Supabase SQL Editor.',
      'MISSING_SCHEMA',
    );
  }
  if (
    err.code === '42501' ||
    (err.message && err.message.toLowerCase().includes('permission denied'))
  ) {
    return new CrmError(
      'Database permissions are incomplete. Re-run the updated SQL script in your Supabase SQL Editor to grant access for your signed-in account.',
      'PERMISSION_DENIED',
    );
  }
  return new CrmError(err.message || 'Unable to complete the database request.', 'UNKNOWN');
}

interface RawCustomerRow {
  id: string;
  phone_e164: string;
  phone_display: string;
  name?: string | null;
  email?: string | null;
  category?: string | null;
  status: string;
  advance_amount?: number | string | null;
  last_call_at?: string | null;
  next_followup_at?: string | null;
  last_whatsapp_at?: string | null;
  last_email_at?: string | null;
  whatsapp_opt_out?: boolean | null;
  delivered_at?: string | null;
  subscription_price?: number | string | null;
  subscription_days?: number | string | null;
  subscription_start_at?: string | null;
  subscription_renews_at?: string | null;
  created_at: string;
  updated_at: string;
}

function hydrateCustomer(
  row: RawCustomerRow,
  noteStats?: { count: number; latest: string | null; latestAt: string | null },
): Customer {
  const status = VALID_STATUSES.has(row.status as CustomerStatus)
    ? (row.status as CustomerStatus)
    : 'new';
  return {
    id: row.id,
    phone_e164: row.phone_e164,
    phone_display: row.phone_display,
    name: row.name ?? '',
    email: row.email ?? '',
    category: row.category ?? '',
    status,
    advance_amount: Number(row.advance_amount) || 0,
    last_call_at: row.last_call_at ?? null,
    next_followup_at: row.next_followup_at ?? null,
    last_whatsapp_at: row.last_whatsapp_at ?? null,
    last_email_at: row.last_email_at ?? null,
    whatsapp_opt_out: Boolean(row.whatsapp_opt_out),
    delivered_at: row.delivered_at ?? null,
    subscription_price: Number(row.subscription_price) || 0,
    subscription_days: Math.max(0, Math.round(Number(row.subscription_days) || 0)),
    subscription_start_at: row.subscription_start_at ?? null,
    subscription_renews_at: row.subscription_renews_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    notes_count: noteStats?.count ?? 0,
    latest_note: noteStats?.latest ?? null,
    latest_note_at: noteStats?.latestAt ?? null,
  };
}

function clampMoney(val: number | undefined): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(999999999, Math.round(num * 100) / 100);
}

function clampDays(val: number | undefined): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(3650, Math.round(num));
}

export function createSupabaseRepository(
  client: SupabaseClient,
  userId: string,
): CrmRepository {
  return {
    mode: 'supabase',

    async listCustomers() {
      const { data: rows, error } = await client
        .from('customers')
        .select(CUSTOMER_SELECT_COLUMNS)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw mapSupabaseError(error);

      const customers = (rows ?? []) as RawCustomerRow[];
      if (customers.length === 0) return [];

      const { data: notes, error: notesError } = await client
        .from('customer_notes')
        .select('customer_id, body, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (notesError) throw mapSupabaseError(notesError);

      const statsMap = new Map<string, { count: number; latest: string | null; latestAt: string | null }>();
      for (const n of notes ?? []) {
        const existing = statsMap.get(n.customer_id);
        if (!existing) {
          statsMap.set(n.customer_id, {
            count: 1,
            latest: n.body,
            latestAt: n.created_at,
          });
        } else {
          existing.count += 1;
        }
      }

      return customers.map((row) => hydrateCustomer(row, statsMap.get(row.id)));
    },

    async createCustomer(input) {
      const payload = {
        user_id: userId,
        phone_e164: input.phone_e164,
        phone_display: input.phone_display,
        name: input.name.trim().slice(0, 120),
        email: (input.email ?? '').trim().slice(0, 254),
        category: input.category.trim().slice(0, 80),
        status: input.status,
        advance_amount: clampMoney(input.advance_amount),
        last_call_at: input.last_call_at ?? null,
        next_followup_at: input.next_followup_at ?? null,
        delivered_at: input.delivered_at ?? null,
        subscription_price: clampMoney(input.subscription_price),
        subscription_days: clampDays(input.subscription_days),
        subscription_start_at: input.subscription_start_at ?? null,
        subscription_renews_at: input.subscription_renews_at ?? null,
      };

      const { data, error } = await client
        .from('customers')
        .insert(payload)
        .select(CUSTOMER_SELECT_COLUMNS)
        .single();

      if (error || !data) throw mapSupabaseError(error);

      const initialNote = input.initial_note?.trim().slice(0, 4000);
      if (initialNote) {
        const { data: noteRow, error: noteErr } = await client
          .from('customer_notes')
          .insert({
            customer_id: data.id,
            user_id: userId,
            body: initialNote,
          })
          .select('body, created_at')
          .single();

        if (!noteErr && noteRow) {
          return hydrateCustomer(data as RawCustomerRow, {
            count: 1,
            latest: noteRow.body,
            latestAt: noteRow.created_at,
          });
        }
      }

      return hydrateCustomer(data as RawCustomerRow);
    },

    async updateCustomer(id, patch) {
      const updatePayload: Record<string, unknown> = {};
      if (patch.phone_e164 !== undefined) updatePayload.phone_e164 = patch.phone_e164;
      if (patch.phone_display !== undefined) updatePayload.phone_display = patch.phone_display;
      if (patch.name !== undefined) updatePayload.name = patch.name.trim().slice(0, 120);
      if (patch.email !== undefined) updatePayload.email = patch.email.trim().slice(0, 254);
      if (patch.category !== undefined) updatePayload.category = patch.category.trim().slice(0, 80);
      if (patch.status !== undefined) updatePayload.status = patch.status;
      if (patch.advance_amount !== undefined) {
        updatePayload.advance_amount = clampMoney(patch.advance_amount);
      }
      if (patch.last_call_at !== undefined) updatePayload.last_call_at = patch.last_call_at;
      if (patch.next_followup_at !== undefined) updatePayload.next_followup_at = patch.next_followup_at;
      if (patch.last_whatsapp_at !== undefined) updatePayload.last_whatsapp_at = patch.last_whatsapp_at;
      if (patch.last_email_at !== undefined) updatePayload.last_email_at = patch.last_email_at;
      if (patch.whatsapp_opt_out !== undefined) updatePayload.whatsapp_opt_out = patch.whatsapp_opt_out;
      if (patch.delivered_at !== undefined) updatePayload.delivered_at = patch.delivered_at;
      if (patch.subscription_price !== undefined) {
        updatePayload.subscription_price = clampMoney(patch.subscription_price);
      }
      if (patch.subscription_days !== undefined) {
        updatePayload.subscription_days = clampDays(patch.subscription_days);
      }
      if (patch.subscription_start_at !== undefined) {
        updatePayload.subscription_start_at = patch.subscription_start_at;
      }
      if (patch.subscription_renews_at !== undefined) {
        updatePayload.subscription_renews_at = patch.subscription_renews_at;
      }

      const { data, error } = await client
        .from('customers')
        .update(updatePayload)
        .eq('id', id)
        .eq('user_id', userId)
        .select(CUSTOMER_SELECT_COLUMNS)
        .single();

      if (error || !data) throw mapSupabaseError(error);
      return hydrateCustomer(data as RawCustomerRow);
    },

    async deleteCustomer(id) {
      const { error } = await client
        .from('customers')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);
      if (error) throw mapSupabaseError(error);
    },

    async listNotes(customerId) {
      const { data, error } = await client
        .from('customer_notes')
        .select('id, customer_id, body, created_at, updated_at')
        .eq('customer_id', customerId)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw mapSupabaseError(error);
      return (data ?? []) as CustomerNote[];
    },

    async addNote(customerId, body) {
      const trimmed = body.trim().slice(0, 4000);
      if (!trimmed) throw new CrmError('Please enter a note before saving.', 'VALIDATION');

      const { data, error } = await client
        .from('customer_notes')
        .insert({
          customer_id: customerId,
          user_id: userId,
          body: trimmed,
        })
        .select('id, customer_id, body, created_at, updated_at')
        .single();

      if (error || !data) throw mapSupabaseError(error);
      return data as CustomerNote;
    },

    async updateNote(noteId, body) {
      const trimmed = body.trim().slice(0, 4000);
      if (!trimmed) throw new CrmError('Note cannot be empty.', 'VALIDATION');

      const { data, error } = await client
        .from('customer_notes')
        .update({ body: trimmed })
        .eq('id', noteId)
        .eq('user_id', userId)
        .select('id, customer_id, body, created_at, updated_at')
        .single();

      if (error || !data) throw mapSupabaseError(error);
      return data as CustomerNote;
    },

    async deleteNote(noteId) {
      const { error } = await client
        .from('customer_notes')
        .delete()
        .eq('id', noteId)
        .eq('user_id', userId);
      if (error) throw mapSupabaseError(error);
    },

    async listTemplates() {
      const { data, error } = await client
        .from('whatsapp_templates')
        .select('id, title, stage, body, meta_template_name, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });

      if (error) throw mapSupabaseError(error);

      if ((data ?? []).length === 0) {
        const seedRows = STARTER_TEMPLATES.map((t) => ({
          user_id: userId,
          title: t.title,
          stage: t.stage,
          body: t.body,
        }));
        const { data: seeded, error: seedError } = await client
          .from('whatsapp_templates')
          .insert(seedRows)
          .select('id, title, stage, body, meta_template_name, created_at, updated_at');
        if (seedError) throw mapSupabaseError(seedError);
        return (seeded ?? []) as WhatsAppTemplate[];
      }

      return (data ?? []) as WhatsAppTemplate[];
    },

    async createTemplate(input) {
      const title = input.title.trim().slice(0, 80);
      const body = input.body.trim().slice(0, 2000);
      if (!title || !body) {
        throw new CrmError('Title and message body are required.', 'VALIDATION');
      }
      const { data, error } = await client
        .from('whatsapp_templates')
        .insert({
          user_id: userId,
          title,
          stage: input.stage,
          body,
        })
        .select('id, title, stage, body, meta_template_name, created_at, updated_at')
        .single();

      if (error || !data) throw mapSupabaseError(error);
      return data as WhatsAppTemplate;
    },

    async updateTemplate(id, patch) {
      const payload: Record<string, unknown> = {};
      if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 80);
      if (patch.stage !== undefined) payload.stage = patch.stage;
      if (patch.body !== undefined) payload.body = patch.body.trim().slice(0, 2000);

      const { data, error } = await client
        .from('whatsapp_templates')
        .update(payload)
        .eq('id', id)
        .eq('user_id', userId)
        .select('id, title, stage, body, meta_template_name, created_at, updated_at')
        .single();

      if (error || !data) throw mapSupabaseError(error);
      return data as WhatsAppTemplate;
    },

    async deleteTemplate(id) {
      const { error } = await client
        .from('whatsapp_templates')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);
      if (error) throw mapSupabaseError(error);
    },

    async listWhatsAppLogs(customerId) {
      const { data, error } = await client
        .from('whatsapp_logs')
        .select('id, customer_id, channel, status, template_title, message_body, meta_message_id, created_at')
        .eq('customer_id', customerId)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw mapSupabaseError(error);
      return (data ?? []) as WhatsAppLog[];
    },

    async addWhatsAppLog(input) {
      const nowIso = new Date().toISOString();
      const { data, error } = await client
        .from('whatsapp_logs')
        .insert({
          customer_id: input.customerId,
          user_id: userId,
          channel: 'manual',
          status: input.status,
          template_title: input.templateTitle.slice(0, 80),
          message_body: input.messageBody.trim().slice(0, 4000),
        })
        .select('id, customer_id, channel, status, template_title, message_body, meta_message_id, created_at')
        .single();

      if (error || !data) throw mapSupabaseError(error);

      await client
        .from('customers')
        .update({ last_whatsapp_at: nowIso })
        .eq('id', input.customerId)
        .eq('user_id', userId);

      return data as WhatsAppLog;
    },

    async listEmailTemplates() {
      const { data, error } = await client
        .from('email_templates')
        .select('id, title, stage, subject, body, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });

      if (error) throw mapSupabaseError(error);

      if ((data ?? []).length === 0) {
        const seedRows = STARTER_EMAIL_TEMPLATES.map((t) => ({
          user_id: userId,
          title: t.title,
          stage: t.stage,
          subject: t.subject,
          body: t.body,
        }));
        const { data: seeded, error: seedError } = await client
          .from('email_templates')
          .insert(seedRows)
          .select('id, title, stage, subject, body, created_at, updated_at');
        if (seedError) throw mapSupabaseError(seedError);
        return (seeded ?? []) as EmailTemplate[];
      }

      return (data ?? []) as EmailTemplate[];
    },

    async createEmailTemplate(input) {
      const title = input.title.trim().slice(0, 80);
      const subject = input.subject.trim().slice(0, 200);
      const body = input.body.trim().slice(0, 4000);
      if (!title || !subject || !body) {
        throw new CrmError('Title, subject, and message body are required.', 'VALIDATION');
      }
      const { data, error } = await client
        .from('email_templates')
        .insert({
          user_id: userId,
          title,
          stage: input.stage,
          subject,
          body,
        })
        .select('id, title, stage, subject, body, created_at, updated_at')
        .single();

      if (error || !data) throw mapSupabaseError(error);
      return data as EmailTemplate;
    },

    async updateEmailTemplate(id, patch) {
      const payload: Record<string, unknown> = {};
      if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 80);
      if (patch.stage !== undefined) payload.stage = patch.stage;
      if (patch.subject !== undefined) payload.subject = patch.subject.trim().slice(0, 200);
      if (patch.body !== undefined) payload.body = patch.body.trim().slice(0, 4000);

      const { data, error } = await client
        .from('email_templates')
        .update(payload)
        .eq('id', id)
        .eq('user_id', userId)
        .select('id, title, stage, subject, body, created_at, updated_at')
        .single();

      if (error || !data) throw mapSupabaseError(error);
      return data as EmailTemplate;
    },

    async deleteEmailTemplate(id) {
      const { error } = await client
        .from('email_templates')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);
      if (error) throw mapSupabaseError(error);
    },

    async listEmailLogs(customerId) {
      const { data, error } = await client
        .from('email_logs')
        .select('id, customer_id, channel, template_title, subject, message_body, created_at')
        .eq('customer_id', customerId)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw mapSupabaseError(error);
      return (data ?? []) as EmailLog[];
    },

    async addEmailLog(input) {
      const nowIso = new Date().toISOString();
      const { data, error } = await client
        .from('email_logs')
        .insert({
          customer_id: input.customerId,
          user_id: userId,
          channel: input.channel,
          template_title: input.templateTitle.slice(0, 80),
          subject: input.subject.trim().slice(0, 200),
          message_body: input.messageBody.trim().slice(0, 8000),
        })
        .select('id, customer_id, channel, template_title, subject, message_body, created_at')
        .single();

      if (error || !data) throw mapSupabaseError(error);

      await client
        .from('customers')
        .update({ last_email_at: nowIso })
        .eq('id', input.customerId)
        .eq('user_id', userId);

      return data as EmailLog;
    },
  };
}

// Temporary empty browser-only storage used only when Supabase env vars are not yet configured.
const LOCAL_KEYS = {
  customers: 'shopsteward_preview_customers_v1',
  notes: 'shopsteward_preview_notes_v1',
  templates: 'shopsteward_preview_templates_v1',
  logs: 'shopsteward_preview_logs_v1',
  emailTemplates: 'shopsteward_preview_email_templates_v1',
  emailLogs: 'shopsteward_preview_email_logs_v1',
};

type StoredLocalCustomer = Omit<Customer, 'notes_count' | 'latest_note' | 'latest_note_at'>;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in preview mode.
  }
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeLocalCustomer(c: Partial<StoredLocalCustomer> & { id: string; phone_e164: string; phone_display: string; status: string; created_at: string; updated_at: string }): StoredLocalCustomer {
  const status = VALID_STATUSES.has(c.status as CustomerStatus)
    ? (c.status as CustomerStatus)
    : 'new';
  return {
    id: c.id,
    phone_e164: c.phone_e164,
    phone_display: c.phone_display,
    name: c.name ?? '',
    email: c.email ?? '',
    category: c.category ?? '',
    status,
    advance_amount: Number(c.advance_amount) || 0,
    last_call_at: c.last_call_at ?? null,
    next_followup_at: c.next_followup_at ?? null,
    last_whatsapp_at: c.last_whatsapp_at ?? null,
    last_email_at: c.last_email_at ?? null,
    whatsapp_opt_out: Boolean(c.whatsapp_opt_out),
    delivered_at: c.delivered_at ?? null,
    subscription_price: Number(c.subscription_price) || 0,
    subscription_days: clampDays(c.subscription_days),
    subscription_start_at: c.subscription_start_at ?? null,
    subscription_renews_at: c.subscription_renews_at ?? null,
    created_at: c.created_at,
    updated_at: c.updated_at,
  };
}

export function createLocalRepository(): CrmRepository {
  return {
    mode: 'local',

    async listCustomers() {
      const rawCustomers = readJson<StoredLocalCustomer[]>(LOCAL_KEYS.customers, []);
      const notes = readJson<CustomerNote[]>(LOCAL_KEYS.notes, []);

      const stats = new Map<string, { count: number; latest: string | null; latestAt: string | null }>();
      const sortedNotes = [...notes].sort((a, b) => b.created_at.localeCompare(a.created_at));
      for (const n of sortedNotes) {
        const cur = stats.get(n.customer_id);
        if (!cur) {
          stats.set(n.customer_id, { count: 1, latest: n.body, latestAt: n.created_at });
        } else {
          cur.count += 1;
        }
      }

      return rawCustomers
        .map((c) => {
          const normalized = normalizeLocalCustomer(c);
          return {
            ...normalized,
            notes_count: stats.get(normalized.id)?.count ?? 0,
            latest_note: stats.get(normalized.id)?.latest ?? null,
            latest_note_at: stats.get(normalized.id)?.latestAt ?? null,
          };
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async createCustomer(input) {
      const list = readJson<StoredLocalCustomer[]>(LOCAL_KEYS.customers, []).map(
        normalizeLocalCustomer,
      );
      if (list.some((c) => c.phone_e164 === input.phone_e164)) {
        throw new CrmError('This phone number is already in your list.', 'DUPLICATE_PHONE');
      }
      const now = new Date().toISOString();
      const created: StoredLocalCustomer = {
        id: makeId(),
        phone_e164: input.phone_e164,
        phone_display: input.phone_display,
        name: input.name.trim().slice(0, 120),
        email: (input.email ?? '').trim().slice(0, 254),
        category: input.category.trim().slice(0, 80),
        status: input.status,
        advance_amount: clampMoney(input.advance_amount),
        last_call_at: input.last_call_at ?? null,
        next_followup_at: input.next_followup_at ?? null,
        last_whatsapp_at: null,
        last_email_at: null,
        whatsapp_opt_out: false,
        delivered_at: input.delivered_at ?? null,
        subscription_price: clampMoney(input.subscription_price),
        subscription_days: clampDays(input.subscription_days),
        subscription_start_at: input.subscription_start_at ?? null,
        subscription_renews_at: input.subscription_renews_at ?? null,
        created_at: now,
        updated_at: now,
      };
      writeJson(LOCAL_KEYS.customers, [created, ...list]);

      const initialNote = input.initial_note?.trim().slice(0, 4000);
      if (initialNote) {
        const notes = readJson<CustomerNote[]>(LOCAL_KEYS.notes, []);
        const note: CustomerNote = {
          id: makeId(),
          customer_id: created.id,
          body: initialNote,
          created_at: now,
          updated_at: now,
        };
        writeJson(LOCAL_KEYS.notes, [note, ...notes]);
        return { ...created, notes_count: 1, latest_note: note.body, latest_note_at: note.created_at };
      }

      return { ...created, notes_count: 0, latest_note: null, latest_note_at: null };
    },

    async updateCustomer(id, patch) {
      const list = readJson<StoredLocalCustomer[]>(LOCAL_KEYS.customers, []).map(
        normalizeLocalCustomer,
      );
      if (patch.phone_e164 && list.some((c) => c.id !== id && c.phone_e164 === patch.phone_e164)) {
        throw new CrmError('This phone number is already in your list.', 'DUPLICATE_PHONE');
      }
      const now = new Date().toISOString();
      let updatedItem: StoredLocalCustomer | null = null;
      const next = list.map((c) => {
        if (c.id !== id) return c;
        updatedItem = {
          ...c,
          ...patch,
          name: patch.name !== undefined ? patch.name.trim().slice(0, 120) : c.name,
          email: patch.email !== undefined ? patch.email.trim().slice(0, 254) : c.email,
          category: patch.category !== undefined ? patch.category.trim().slice(0, 80) : c.category,
          advance_amount:
            patch.advance_amount !== undefined ? clampMoney(patch.advance_amount) : c.advance_amount,
          subscription_price:
            patch.subscription_price !== undefined
              ? clampMoney(patch.subscription_price)
              : c.subscription_price,
          subscription_days:
            patch.subscription_days !== undefined
              ? clampDays(patch.subscription_days)
              : c.subscription_days,
          updated_at: now,
        };
        return updatedItem;
      });
      if (!updatedItem) throw new CrmError('Customer not found.');
      writeJson(LOCAL_KEYS.customers, next);
      return {
        ...(updatedItem as StoredLocalCustomer),
        notes_count: 0,
        latest_note: null,
        latest_note_at: null,
      };
    },

    async deleteCustomer(id) {
      const list = readJson<StoredLocalCustomer[]>(LOCAL_KEYS.customers, []);
      writeJson(
        LOCAL_KEYS.customers,
        list.filter((c) => c.id !== id),
      );
      const notes = readJson<CustomerNote[]>(LOCAL_KEYS.notes, []);
      writeJson(
        LOCAL_KEYS.notes,
        notes.filter((n) => n.customer_id !== id),
      );
      const logs = readJson<WhatsAppLog[]>(LOCAL_KEYS.logs, []);
      writeJson(
        LOCAL_KEYS.logs,
        logs.filter((l) => l.customer_id !== id),
      );
      const emailLogs = readJson<EmailLog[]>(LOCAL_KEYS.emailLogs, []);
      writeJson(
        LOCAL_KEYS.emailLogs,
        emailLogs.filter((l) => l.customer_id !== id),
      );
    },

    async listNotes(customerId) {
      return readJson<CustomerNote[]>(LOCAL_KEYS.notes, [])
        .filter((n) => n.customer_id === customerId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async addNote(customerId, body) {
      const trimmed = body.trim().slice(0, 4000);
      if (!trimmed) throw new CrmError('Please enter a note before saving.', 'VALIDATION');
      const now = new Date().toISOString();
      const note: CustomerNote = {
        id: makeId(),
        customer_id: customerId,
        body: trimmed,
        created_at: now,
        updated_at: now,
      };
      const notes = readJson<CustomerNote[]>(LOCAL_KEYS.notes, []);
      writeJson(LOCAL_KEYS.notes, [note, ...notes]);
      return note;
    },

    async updateNote(noteId, body) {
      const trimmed = body.trim().slice(0, 4000);
      if (!trimmed) throw new CrmError('Note cannot be empty.', 'VALIDATION');
      const now = new Date().toISOString();
      const notes = readJson<CustomerNote[]>(LOCAL_KEYS.notes, []);
      let found: CustomerNote | null = null;
      const next = notes.map((n) => {
        if (n.id !== noteId) return n;
        found = { ...n, body: trimmed, updated_at: now };
        return found;
      });
      if (!found) throw new CrmError('Note not found.');
      writeJson(LOCAL_KEYS.notes, next);
      return found;
    },

    async deleteNote(noteId) {
      const notes = readJson<CustomerNote[]>(LOCAL_KEYS.notes, []);
      writeJson(
        LOCAL_KEYS.notes,
        notes.filter((n) => n.id !== noteId),
      );
    },

    async listTemplates() {
      const existing = readJson<WhatsAppTemplate[] | null>(LOCAL_KEYS.templates, null);
      if (existing !== null) return existing;
      const now = new Date().toISOString();
      const seeded: WhatsAppTemplate[] = STARTER_TEMPLATES.map((t) => ({
        id: makeId(),
        title: t.title,
        stage: t.stage,
        body: t.body,
        created_at: now,
        updated_at: now,
      }));
      writeJson(LOCAL_KEYS.templates, seeded);
      return seeded;
    },

    async createTemplate(input) {
      const title = input.title.trim().slice(0, 80);
      const body = input.body.trim().slice(0, 2000);
      if (!title || !body) throw new CrmError('Title and message body are required.', 'VALIDATION');
      const now = new Date().toISOString();
      const created: WhatsAppTemplate = {
        id: makeId(),
        title,
        stage: input.stage,
        body,
        created_at: now,
        updated_at: now,
      };
      const list = readJson<WhatsAppTemplate[]>(LOCAL_KEYS.templates, []);
      writeJson(LOCAL_KEYS.templates, [...list, created]);
      return created;
    },

    async updateTemplate(id, patch) {
      const list = readJson<WhatsAppTemplate[]>(LOCAL_KEYS.templates, []);
      const now = new Date().toISOString();
      let found: WhatsAppTemplate | null = null;
      const next = list.map((t) => {
        if (t.id !== id) return t;
        found = {
          ...t,
          title: patch.title !== undefined ? patch.title.trim().slice(0, 80) : t.title,
          stage: patch.stage !== undefined ? patch.stage : t.stage,
          body: patch.body !== undefined ? patch.body.trim().slice(0, 2000) : t.body,
          updated_at: now,
        };
        return found;
      });
      if (!found) throw new CrmError('Template not found.');
      writeJson(LOCAL_KEYS.templates, next);
      return found;
    },

    async deleteTemplate(id) {
      const list = readJson<WhatsAppTemplate[]>(LOCAL_KEYS.templates, []);
      writeJson(
        LOCAL_KEYS.templates,
        list.filter((t) => t.id !== id),
      );
    },

    async listWhatsAppLogs(customerId) {
      return readJson<WhatsAppLog[]>(LOCAL_KEYS.logs, [])
        .filter((l) => l.customer_id === customerId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async addWhatsAppLog(input) {
      const now = new Date().toISOString();
      const entry: WhatsAppLog = {
        id: makeId(),
        customer_id: input.customerId,
        channel: 'manual',
        status: input.status,
        template_title: input.templateTitle.slice(0, 80),
        message_body: input.messageBody.trim().slice(0, 4000),
        created_at: now,
      };
      const logs = readJson<WhatsAppLog[]>(LOCAL_KEYS.logs, []);
      writeJson(LOCAL_KEYS.logs, [entry, ...logs]);

      const customers = readJson<StoredLocalCustomer[]>(LOCAL_KEYS.customers, []);
      writeJson(
        LOCAL_KEYS.customers,
        customers.map((c) => (c.id === input.customerId ? { ...c, last_whatsapp_at: now } : c)),
      );
      return entry;
    },

    async listEmailTemplates() {
      const existing = readJson<EmailTemplate[] | null>(LOCAL_KEYS.emailTemplates, null);
      if (existing !== null) return existing;
      const now = new Date().toISOString();
      const seeded: EmailTemplate[] = STARTER_EMAIL_TEMPLATES.map((t) => ({
        id: makeId(),
        title: t.title,
        stage: t.stage,
        subject: t.subject,
        body: t.body,
        created_at: now,
        updated_at: now,
      }));
      writeJson(LOCAL_KEYS.emailTemplates, seeded);
      return seeded;
    },

    async createEmailTemplate(input) {
      const title = input.title.trim().slice(0, 80);
      const subject = input.subject.trim().slice(0, 200);
      const body = input.body.trim().slice(0, 4000);
      if (!title || !subject || !body) {
        throw new CrmError('Title, subject, and message body are required.', 'VALIDATION');
      }
      const now = new Date().toISOString();
      const created: EmailTemplate = {
        id: makeId(),
        title,
        stage: input.stage,
        subject,
        body,
        created_at: now,
        updated_at: now,
      };
      const list = readJson<EmailTemplate[]>(LOCAL_KEYS.emailTemplates, []);
      writeJson(LOCAL_KEYS.emailTemplates, [...list, created]);
      return created;
    },

    async updateEmailTemplate(id, patch) {
      const list = readJson<EmailTemplate[]>(LOCAL_KEYS.emailTemplates, []);
      const now = new Date().toISOString();
      let found: EmailTemplate | null = null;
      const next = list.map((t) => {
        if (t.id !== id) return t;
        found = {
          ...t,
          title: patch.title !== undefined ? patch.title.trim().slice(0, 80) : t.title,
          stage: patch.stage !== undefined ? patch.stage : t.stage,
          subject: patch.subject !== undefined ? patch.subject.trim().slice(0, 200) : t.subject,
          body: patch.body !== undefined ? patch.body.trim().slice(0, 4000) : t.body,
          updated_at: now,
        };
        return found;
      });
      if (!found) throw new CrmError('Template not found.');
      writeJson(LOCAL_KEYS.emailTemplates, next);
      return found;
    },

    async deleteEmailTemplate(id) {
      const list = readJson<EmailTemplate[]>(LOCAL_KEYS.emailTemplates, []);
      writeJson(
        LOCAL_KEYS.emailTemplates,
        list.filter((t) => t.id !== id),
      );
    },

    async listEmailLogs(customerId) {
      return readJson<EmailLog[]>(LOCAL_KEYS.emailLogs, [])
        .filter((l) => l.customer_id === customerId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async addEmailLog(input) {
      const now = new Date().toISOString();
      const entry: EmailLog = {
        id: makeId(),
        customer_id: input.customerId,
        channel: input.channel,
        template_title: input.templateTitle.slice(0, 80),
        subject: input.subject.trim().slice(0, 200),
        message_body: input.messageBody.trim().slice(0, 8000),
        created_at: now,
      };
      const logs = readJson<EmailLog[]>(LOCAL_KEYS.emailLogs, []);
      writeJson(LOCAL_KEYS.emailLogs, [entry, ...logs]);

      const customers = readJson<StoredLocalCustomer[]>(LOCAL_KEYS.customers, []);
      writeJson(
        LOCAL_KEYS.customers,
        customers.map((c) => (c.id === input.customerId ? { ...c, last_email_at: now } : c)),
      );
      return entry;
    },
  };
}
