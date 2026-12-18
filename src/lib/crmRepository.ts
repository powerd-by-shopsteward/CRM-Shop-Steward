import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  CreateCustomerInput,
  Customer,
  CustomerNote,
  CustomerStatus,
  TemplateStage,
  UpdateCustomerInput,
  WhatsAppLog,
  WhatsAppTemplate,
} from '../types/crm';
import { STARTER_TEMPLATES } from './defaultTemplates';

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
}

const VALID_STATUSES = new Set<CustomerStatus>([
  'new',
  'interested',
  'hold',
  'advance',
  'confirmed',
  'not_interested',
]);

function mapSupabaseError(err: { code?: string; message?: string } | null): CrmError {
  if (!err) return new CrmError('Something went wrong. Please try again.');
  if (err.code === '23505') {
    return new CrmError('This phone number is already in your customer list.', 'DUPLICATE_PHONE');
  }
  if (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    (err.message && err.message.includes('schema cache'))
  ) {
    return new CrmError(
      'Database tables are not created yet. Run the SQL schema in your Supabase SQL Editor.',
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
  name: string;
  category: string;
  status: string;
  advance_amount: number | string;
  last_call_at: string | null;
  next_followup_at: string | null;
  last_whatsapp_at: string | null;
  whatsapp_opt_out: boolean;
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
    category: row.category ?? '',
    status,
    advance_amount: Number(row.advance_amount) || 0,
    last_call_at: row.last_call_at ?? null,
    next_followup_at: row.next_followup_at ?? null,
    last_whatsapp_at: row.last_whatsapp_at ?? null,
    whatsapp_opt_out: Boolean(row.whatsapp_opt_out),
    created_at: row.created_at,
    updated_at: row.updated_at,
    notes_count: noteStats?.count ?? 0,
    latest_note: noteStats?.latest ?? null,
    latest_note_at: noteStats?.latestAt ?? null,
  };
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
        .select(
          'id, phone_e164, phone_display, name, category, status, advance_amount, last_call_at, next_followup_at, last_whatsapp_at, whatsapp_opt_out, created_at, updated_at',
        )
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
        category: input.category.trim().slice(0, 80),
        status: input.status,
        advance_amount: Math.max(0, Number(input.advance_amount) || 0),
        last_call_at: input.last_call_at ?? null,
        next_followup_at: input.next_followup_at ?? null,
      };

      const { data, error } = await client
        .from('customers')
        .insert(payload)
        .select(
          'id, phone_e164, phone_display, name, category, status, advance_amount, last_call_at, next_followup_at, last_whatsapp_at, whatsapp_opt_out, created_at, updated_at',
        )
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
      if (patch.category !== undefined) updatePayload.category = patch.category.trim().slice(0, 80);
      if (patch.status !== undefined) updatePayload.status = patch.status;
      if (patch.advance_amount !== undefined) {
        updatePayload.advance_amount = Math.max(0, Number(patch.advance_amount) || 0);
      }
      if (patch.last_call_at !== undefined) updatePayload.last_call_at = patch.last_call_at;
      if (patch.next_followup_at !== undefined) updatePayload.next_followup_at = patch.next_followup_at;
      if (patch.last_whatsapp_at !== undefined) updatePayload.last_whatsapp_at = patch.last_whatsapp_at;
      if (patch.whatsapp_opt_out !== undefined) updatePayload.whatsapp_opt_out = patch.whatsapp_opt_out;

      const { data, error } = await client
        .from('customers')
        .update(updatePayload)
        .eq('id', id)
        .eq('user_id', userId)
        .select(
          'id, phone_e164, phone_display, name, category, status, advance_amount, last_call_at, next_followup_at, last_whatsapp_at, whatsapp_opt_out, created_at, updated_at',
        )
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
  };
}

// Temporary empty browser-only storage used only when Supabase env vars are not yet configured.
const LOCAL_KEYS = {
  customers: 'shopsteward_preview_customers_v1',
  notes: 'shopsteward_preview_notes_v1',
  templates: 'shopsteward_preview_templates_v1',
  logs: 'shopsteward_preview_logs_v1',
};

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

export function createLocalRepository(): CrmRepository {
  return {
    mode: 'local',

    async listCustomers() {
      const customers = readJson<Omit<Customer, 'notes_count' | 'latest_note' | 'latest_note_at'>[]>(
        LOCAL_KEYS.customers,
        [],
      );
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

      return customers
        .map((c) => ({
          ...c,
          notes_count: stats.get(c.id)?.count ?? 0,
          latest_note: stats.get(c.id)?.latest ?? null,
          latest_note_at: stats.get(c.id)?.latestAt ?? null,
        }))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async createCustomer(input) {
      const list = readJson<Omit<Customer, 'notes_count' | 'latest_note' | 'latest_note_at'>[]>(
        LOCAL_KEYS.customers,
        [],
      );
      if (list.some((c) => c.phone_e164 === input.phone_e164)) {
        throw new CrmError('This phone number is already in your customer list.', 'DUPLICATE_PHONE');
      }
      const now = new Date().toISOString();
      const created: Omit<Customer, 'notes_count' | 'latest_note' | 'latest_note_at'> = {
        id: makeId(),
        phone_e164: input.phone_e164,
        phone_display: input.phone_display,
        name: input.name.trim().slice(0, 120),
        category: input.category.trim().slice(0, 80),
        status: input.status,
        advance_amount: Math.max(0, Number(input.advance_amount) || 0),
        last_call_at: input.last_call_at ?? null,
        next_followup_at: input.next_followup_at ?? null,
        last_whatsapp_at: null,
        whatsapp_opt_out: false,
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
      const list = readJson<Omit<Customer, 'notes_count' | 'latest_note' | 'latest_note_at'>[]>(
        LOCAL_KEYS.customers,
        [],
      );
      if (patch.phone_e164 && list.some((c) => c.id !== id && c.phone_e164 === patch.phone_e164)) {
        throw new CrmError('This phone number is already in your customer list.', 'DUPLICATE_PHONE');
      }
      const now = new Date().toISOString();
      let updatedItem: Omit<Customer, 'notes_count' | 'latest_note' | 'latest_note_at'> | null = null;
      const next = list.map((c) => {
        if (c.id !== id) return c;
        updatedItem = {
          ...c,
          ...patch,
          name: patch.name !== undefined ? patch.name.trim().slice(0, 120) : c.name,
          category: patch.category !== undefined ? patch.category.trim().slice(0, 80) : c.category,
          advance_amount:
            patch.advance_amount !== undefined
              ? Math.max(0, Number(patch.advance_amount) || 0)
              : c.advance_amount,
          updated_at: now,
        };
        return updatedItem;
      });
      if (!updatedItem) throw new CrmError('Customer not found.');
      writeJson(LOCAL_KEYS.customers, next);
      return {
        ...(updatedItem as Omit<Customer, 'notes_count' | 'latest_note' | 'latest_note_at'>),
        notes_count: 0,
        latest_note: null,
        latest_note_at: null,
      };
    },

    async deleteCustomer(id) {
      const list = readJson<Omit<Customer, 'notes_count' | 'latest_note' | 'latest_note_at'>[]>(
        LOCAL_KEYS.customers,
        [],
      );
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

      const customers = readJson<Omit<Customer, 'notes_count' | 'latest_note' | 'latest_note_at'>[]>(
        LOCAL_KEYS.customers,
        [],
      );
      writeJson(
        LOCAL_KEYS.customers,
        customers.map((c) => (c.id === input.customerId ? { ...c, last_whatsapp_at: now } : c)),
      );
      return entry;
    },
  };
}
