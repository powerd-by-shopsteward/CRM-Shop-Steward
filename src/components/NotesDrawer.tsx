import { useEffect, useState, type FormEvent } from 'react';
import {
  Mail,
  MessageCircle,
  PackageCheck,
  Pencil,
  PhoneCall,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  LEAD_STATUSES,
  STATUS_MAP,
  type Customer,
  type CustomerNote,
  type CustomerStatus,
  type EmailLog,
  type UpdateCustomerInput,
  type WhatsAppLog,
} from '../types/crm';
import {
  addDaysToDateString,
  buildTelUrl,
  formatCalendarDate,
  formatFullDateTime,
  formatINR,
  formatShortDateTime,
  getSubscriptionStatus,
  isValidCalendarDate,
  isValidEmail,
  normalizeIndianPhone,
  parseAdvanceAmount,
  toLocalDateTimeInputValue,
} from '../lib/format';
import type { CrmRepository } from '../lib/crmRepository';

interface NotesDrawerProps {
  customer: Customer | null;
  repo: CrmRepository;
  categorySuggestionsId: string;
  onClose: () => void;
  onUpdateCustomer: (id: string, patch: UpdateCustomerInput) => Promise<void>;
  onNotesChanged: (
    customerId: string,
    summary: { count: number; latest: string | null; latestAt: string | null },
  ) => void;
  onOpenWhatsApp: (customer: Customer) => void;
  onOpenEmail: (customer: Customer) => void;
  onDeliverOrRenew: (customer: Customer, mode: 'deliver' | 'renew' | 'start') => void;
}

const EMAIL_CHANNEL_LABEL: Record<EmailLog['channel'], string> = {
  gmail: 'Opened in Gmail',
  mail_app: 'Opened Mail app',
  copied: 'Copied',
};

export function NotesDrawer({
  customer,
  repo,
  categorySuggestionsId,
  onClose,
  onUpdateCustomer,
  onNotesChanged,
  onOpenWhatsApp,
  onOpenEmail,
  onDeliverOrRenew,
}: NotesDrawerProps) {
  const [activeTab, setActiveTab] = useState<'notes' | 'whatsapp' | 'email'>('notes');
  const [notes, setNotes] = useState<CustomerNote[]>([]);
  const [logs, setLogs] = useState<WhatsAppLog[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newNote, setNewNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteBody, setEditingNoteBody] = useState('');
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [confirmMoveToLeads, setConfirmMoveToLeads] = useState(false);

  const [phoneDraft, setPhoneDraft] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [emailDraft, setEmailDraft] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [categoryDraft, setCategoryDraft] = useState('');
  const [advanceDraft, setAdvanceDraft] = useState('');
  const [startDateDraft, setStartDateDraft] = useState('');

  const isPayingCustomer = customer?.status === 'confirmed';

  useEffect(() => {
    if (!customer) return;
    setPhoneDraft(customer.phone_display);
    setPhoneError(null);
    setNameDraft(customer.name);
    setEmailDraft(customer.email);
    setEmailError(null);
    setCategoryDraft(customer.category);
    setAdvanceDraft(customer.advance_amount > 0 ? String(customer.advance_amount) : '');
    setStartDateDraft(customer.subscription_start_at ?? '');
    setNewNote('');
    setEditingNoteId(null);
    setConfirmDeleteNoteId(null);
    setConfirmMoveToLeads(false);
    setError(null);
    setActiveTab('notes');

    let cancelled = false;
    setLoading(true);
    const emailLogsPromise =
      customer.status === 'confirmed' ? repo.listEmailLogs(customer.id) : Promise.resolve([]);

    Promise.all([repo.listNotes(customer.id), repo.listWhatsAppLogs(customer.id), emailLogsPromise])
      .then(([noteRows, logRows, mailRows]) => {
        if (cancelled) return;
        setNotes(noteRows);
        setLogs(logRows);
        setEmailLogs(mailRows);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load history.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [customer?.id, repo]);

  useEffect(() => {
    if (!isPayingCustomer && activeTab === 'email') {
      setActiveTab('notes');
    }
  }, [isPayingCustomer, activeTab]);

  useEffect(() => {
    if (!customer?.id || !customer.last_whatsapp_at) return;
    let cancelled = false;
    repo
      .listWhatsAppLogs(customer.id)
      .then((logRows) => {
        if (!cancelled) setLogs(logRows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [customer?.id, customer?.last_whatsapp_at, repo]);

  useEffect(() => {
    if (!customer?.id || customer.status !== 'confirmed') return;
    let cancelled = false;
    repo
      .listEmailLogs(customer.id)
      .then((mailRows) => {
        if (!cancelled) setEmailLogs(mailRows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [customer?.id, customer?.status, customer?.last_email_at, repo]);

  useEffect(() => {
    if (!customer?.id || !customer.latest_note_at) return;
    let cancelled = false;
    repo
      .listNotes(customer.id)
      .then((noteRows) => {
        if (!cancelled) setNotes(noteRows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [customer?.id, customer?.latest_note_at, customer?.notes_count, repo]);

  useEffect(() => {
    if (!customer) return;
    setNameDraft(customer.name);
    setEmailDraft(customer.email);
    setEmailError(null);
    setCategoryDraft(customer.category);
    setPhoneDraft(customer.phone_display);
    setAdvanceDraft(customer.advance_amount > 0 ? String(customer.advance_amount) : '');
    setStartDateDraft(customer.subscription_start_at ?? '');
  }, [
    customer?.name,
    customer?.email,
    customer?.category,
    customer?.phone_display,
    customer?.advance_amount,
    customer?.subscription_start_at,
  ]);

  useEffect(() => {
    if (!customer) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [customer, onClose]);

  if (!customer) return null;

  function emitSummary(nextNotes: CustomerNote[]) {
    if (!customer) return;
    onNotesChanged(customer.id, {
      count: nextNotes.length,
      latest: nextNotes[0]?.body ?? null,
      latestAt: nextNotes[0]?.created_at ?? null,
    });
  }

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    if (!customer) return;
    const trimmed = newNote.trim();
    if (!trimmed) return;

    setSavingNote(true);
    setError(null);
    try {
      const created = await repo.addNote(customer.id, trimmed);
      const next = [created, ...notes];
      setNotes(next);
      setNewNote('');
      emitSummary(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save note.');
    } finally {
      setSavingNote(false);
    }
  }

  async function handleSaveEdit(noteId: string) {
    const trimmed = editingNoteBody.trim();
    if (!trimmed) return;
    setError(null);
    try {
      const updated = await repo.updateNote(noteId, trimmed);
      const next = notes.map((n) => (n.id === noteId ? updated : n));
      setNotes(next);
      setEditingNoteId(null);
      setEditingNoteBody('');
      emitSummary(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update note.');
    }
  }

  async function handleDeleteNote(noteId: string) {
    setError(null);
    try {
      await repo.deleteNote(noteId);
      const next = notes.filter((n) => n.id !== noteId);
      setNotes(next);
      setConfirmDeleteNoteId(null);
      emitSummary(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete note.');
    }
  }

  async function handlePhoneBlur() {
    if (!customer) return;
    const normalized = normalizeIndianPhone(phoneDraft);
    if (!normalized) {
      setPhoneError('Enter a valid phone number.');
      setPhoneDraft(customer.phone_display);
      return;
    }
    setPhoneError(null);
    if (normalized.e164 !== customer.phone_e164) {
      try {
        await onUpdateCustomer(customer.id, {
          phone_e164: normalized.e164,
          phone_display: normalized.display,
        });
      } catch (err) {
        setPhoneError(err instanceof Error ? err.message : 'Could not update phone number.');
        setPhoneDraft(customer.phone_display);
      }
    }
  }

  async function handleEmailBlur() {
    if (!customer) return;
    const trimmed = emailDraft.trim();
    if (trimmed === customer.email) {
      setEmailError(null);
      return;
    }
    if (trimmed && !isValidEmail(trimmed)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailError(null);
    try {
      await onUpdateCustomer(customer.id, { email: trimmed });
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Could not update email.');
      setEmailDraft(customer.email);
    }
  }

  async function handleMoveBackToLeads() {
    if (!customer) return;
    const targetStatus: CustomerStatus = customer.advance_amount > 0 ? 'advance' : 'interested';
    await onUpdateCustomer(customer.id, { status: targetStatus });
    setConfirmMoveToLeads(false);
  }

  const showAdvance =
    customer.status === 'advance' || customer.status === 'confirmed' || customer.advance_amount > 0;
  const canDeliver = customer.status === 'advance' && customer.advance_amount > 0;
  const statusMeta = STATUS_MAP[customer.status];
  const sub = isPayingCustomer ? getSubscriptionStatus(customer) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={isPayingCustomer ? 'Customer details and notes' : 'Lead details and notes'}
    >
      <div className="fixed inset-0 bg-slate-900/35" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full max-w-md bg-white h-full border-l border-slate-200 flex flex-col">
        {/* Drawer header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <input
                type="tel"
                value={phoneDraft}
                onChange={(e) => setPhoneDraft(e.target.value)}
                onBlur={() => void handlePhoneBlur()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
                aria-label="Edit phone number"
                className="text-base font-semibold text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:border-emerald-900 rounded px-1 -ml-1 py-0.5 focus:outline-none w-48 tabular-nums"
              />
              <a
                href={buildTelUrl(customer.phone_e164)}
                title="Call number"
                className="text-xs text-emerald-900 hover:underline whitespace-nowrap"
              >
                Call
              </a>
            </div>
            {phoneError && <p className="text-xs text-red-700">{phoneError}</p>}
            <p className="text-xs text-slate-500 tabular-nums">
              {isPayingCustomer ? 'Customer' : 'Lead'} · Added {formatFullDateTime(customer.created_at)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Subscription summary (paying customers only) */}
          {isPayingCustomer && sub && (
            <div className="bg-[#0F5132]/[0.05] border border-emerald-900/15 rounded-md p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-emerald-950/75">Subscription</div>
                  <div className="mt-0.5 text-lg font-semibold text-[#0B2E22] tabular-nums">
                    {customer.subscription_price > 0
                      ? formatINR(customer.subscription_price)
                      : 'No plan yet'}
                    {customer.subscription_days > 0 && (
                      <span className="text-xs font-normal text-slate-600 ml-1.5">
                        / {customer.subscription_days} days
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onDeliverOrRenew(customer, sub.state === 'none' ? 'start' : 'renew')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3 h-3" />
                  {sub.state === 'none' ? 'Start plan' : 'Renew'}
                </button>
              </div>

              {(sub.state !== 'none' || customer.subscription_start_at) && (
                <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-emerald-900/10 text-xs items-end">
                  <div>
                    <label
                      htmlFor="drawer-subscription-start"
                      className="block text-[11px] text-slate-600 mb-1"
                    >
                      Start date
                    </label>
                    <input
                      id="drawer-subscription-start"
                      type="date"
                      min="1970-01-01"
                      max="2100-12-31"
                      value={startDateDraft}
                      onChange={(e) => {
                        const next = e.target.value;
                        setStartDateDraft(next);
                        if (next === '') {
                          if (customer.subscription_start_at !== null) {
                            void onUpdateCustomer(customer.id, { subscription_start_at: null });
                          }
                          return;
                        }
                        if (isValidCalendarDate(next) && next !== customer.subscription_start_at) {
                          const patch: UpdateCustomerInput = { subscription_start_at: next };
                          if (customer.subscription_days > 0) {
                            patch.subscription_renews_at = addDaysToDateString(
                              next,
                              customer.subscription_days,
                            );
                          }
                          void onUpdateCustomer(customer.id, patch);
                        }
                      }}
                      onBlur={() => {
                        if (startDateDraft && !isValidCalendarDate(startDateDraft)) {
                          setStartDateDraft(customer.subscription_start_at ?? '');
                        }
                      }}
                      className="w-full h-8 px-2 text-xs text-slate-900 bg-white border border-slate-300/90 rounded focus:outline-none focus:border-emerald-900 tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col justify-center min-h-8">
                    <span className="text-[11px] text-slate-500">
                      Renews{' '}
                      <span className="font-medium text-slate-900 tabular-nums">
                        {formatCalendarDate(customer.subscription_renews_at)}
                      </span>
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        sub.state === 'expired'
                          ? 'text-red-700'
                          : sub.state === 'renewing_soon'
                            ? 'text-amber-700'
                            : sub.state === 'active'
                              ? 'text-emerald-900'
                              : 'text-slate-500'
                      }`}
                    >
                      {sub.primary}
                      {sub.hint ? ` · ${sub.hint}` : ''}
                    </span>
                  </div>
                </div>
              )}

              <div className="pt-1 flex items-center justify-between text-xs text-slate-500">
                <span className="tabular-nums">
                  {customer.delivered_at
                    ? `Delivered ${formatCalendarDate(customer.delivered_at.slice(0, 10))}`
                    : 'Paying customer'}
                </span>
                {confirmMoveToLeads ? (
                  <div className="flex items-center gap-2">
                    <span className="text-slate-700">Move to leads?</span>
                    <button
                      type="button"
                      onClick={() => void handleMoveBackToLeads()}
                      className="font-medium text-red-700 hover:underline"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmMoveToLeads(false)}
                      className="text-slate-600 hover:underline"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmMoveToLeads(true)}
                    className="text-slate-500 hover:text-slate-800 hover:underline"
                  >
                    Move back to leads
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Quick details */}
          <div className="grid grid-cols-2 gap-3 pb-5 border-b border-slate-200">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Name</label>
              <input
                type="text"
                maxLength={120}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => {
                  if (nameDraft.trim() !== customer.name) {
                    void onUpdateCustomer(customer.id, { name: nameDraft.trim() });
                  }
                }}
                placeholder="Optional"
                className="w-full h-9 px-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Category</label>
              <input
                type="text"
                maxLength={80}
                list={categorySuggestionsId}
                value={categoryDraft}
                onChange={(e) => setCategoryDraft(e.target.value)}
                onBlur={() => {
                  if (categoryDraft.trim() !== customer.category) {
                    void onUpdateCustomer(customer.id, { category: categoryDraft.trim() });
                  }
                }}
                placeholder="Type category"
                className="w-full h-9 px-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
              />
            </div>

            <div className="col-span-2">
              <label className="block text-xs text-slate-500 mb-1">Email (optional)</label>
              <input
                type="email"
                maxLength={254}
                value={emailDraft}
                onChange={(e) => {
                  setEmailDraft(e.target.value);
                  if (emailError) setEmailError(null);
                }}
                onBlur={() => void handleEmailBlur()}
                placeholder="name@example.com"
                className={`w-full h-9 px-2.5 text-sm bg-slate-50 border rounded-md focus:bg-white focus:outline-none ${
                  emailError
                    ? 'border-red-400 text-red-700'
                    : 'border-slate-200 text-slate-900 focus:border-emerald-900'
                }`}
              />
              {emailError && <p className="mt-1 text-xs text-red-700">{emailError}</p>}
            </div>

            {!isPayingCustomer && (
              <div>
                <label className="block text-xs text-slate-500 mb-1">Status</label>
                <select
                  value={customer.status}
                  onChange={(e) =>
                    void onUpdateCustomer(customer.id, { status: e.target.value as CustomerStatus })
                  }
                  className={`w-full h-9 px-2 text-sm font-medium bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900 ${statusMeta.textClass}`}
                >
                  {LEAD_STATUSES.map((s) => (
                    <option key={s.value} value={s.value} className="text-slate-900 font-normal">
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={isPayingCustomer ? 'col-span-2' : ''}>
              <label className="block text-xs text-slate-500 mb-1">Advance (₹)</label>
              {showAdvance ? (
                <div className="flex items-center h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-md focus-within:bg-white focus-within:border-emerald-900">
                  <span className="text-xs text-slate-500 mr-1">₹</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={advanceDraft}
                    onChange={(e) => setAdvanceDraft(e.target.value)}
                    onBlur={() => {
                      const parsed = parseAdvanceAmount(advanceDraft);
                      if (!parsed.valid) {
                        setAdvanceDraft(
                          customer.advance_amount > 0 ? String(customer.advance_amount) : '',
                        );
                        return;
                      }
                      if (parsed.value !== customer.advance_amount) {
                        void onUpdateCustomer(customer.id, { advance_amount: parsed.value });
                      }
                    }}
                    placeholder="0"
                    className="w-full text-sm text-slate-900 bg-transparent focus:outline-none tabular-nums"
                  />
                </div>
              ) : (
                <div className="h-9 flex items-center text-xs text-slate-400">
                  Set status to Advance
                </div>
              )}
            </div>

            {!isPayingCustomer && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-slate-500">Last call</label>
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateCustomer(customer.id, { last_call_at: new Date().toISOString() })
                      }
                      className="inline-flex items-center gap-1 text-xs text-emerald-900 hover:underline"
                    >
                      <PhoneCall className="w-3 h-3" />
                      Now
                    </button>
                  </div>
                  <input
                    type="datetime-local"
                    value={toLocalDateTimeInputValue(customer.last_call_at)}
                    onChange={(e) =>
                      void onUpdateCustomer(customer.id, {
                        last_call_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                      })
                    }
                    className="w-full h-9 px-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-500 mb-1">Next call</label>
                  <input
                    type="date"
                    value={customer.next_followup_at ?? ''}
                    onChange={(e) =>
                      void onUpdateCustomer(customer.id, {
                        next_followup_at: e.target.value || null,
                      })
                    }
                    className="w-full h-9 px-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
                  />
                </div>
              </>
            )}

            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-slate-500 tabular-nums">
                {customer.last_whatsapp_at
                  ? `Last WhatsApp · ${formatShortDateTime(customer.last_whatsapp_at)}`
                  : 'No WhatsApp logged yet'}
              </span>
              <div className="flex items-center gap-1.5">
                {canDeliver && (
                  <button
                    type="button"
                    onClick={() => onDeliverOrRenew(customer, 'deliver')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    Deliver
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenWhatsApp(customer)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    canDeliver
                      ? 'text-emerald-900 bg-white border border-slate-300 hover:bg-slate-50'
                      : 'text-white bg-emerald-900 hover:bg-emerald-950'
                  }`}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </button>
                {isPayingCustomer && (
                  <button
                    type="button"
                    onClick={() => onOpenEmail(customer)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:border-emerald-900 hover:text-emerald-900 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Mail
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setActiveTab('notes')}
              className={`flex-1 py-1.5 px-2.5 text-xs font-medium rounded transition-colors tabular-nums ${
                activeTab === 'notes'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Notes ({notes.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('whatsapp')}
              className={`flex-1 py-1.5 px-2.5 text-xs font-medium rounded transition-colors tabular-nums ${
                activeTab === 'whatsapp'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              WhatsApp ({logs.length})
            </button>
            {isPayingCustomer && (
              <button
                type="button"
                onClick={() => setActiveTab('email')}
                className={`flex-1 py-1.5 px-2.5 text-xs font-medium rounded transition-colors tabular-nums ${
                  activeTab === 'email'
                    ? 'bg-white text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Mail ({emailLogs.length})
              </button>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="px-3 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md"
            >
              {error}
            </div>
          )}

          {activeTab === 'notes' ? (
            <div className="space-y-4">
              <form onSubmit={handleAddNote} className="space-y-2">
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      void handleAddNote(e);
                    }
                  }}
                  placeholder="Write a call note... (saved with date and time)"
                  aria-label="New timestamped note"
                  className="w-full p-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/15 resize-y"
                />
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">Ctrl + Enter to save</span>
                  <button
                    type="submit"
                    disabled={savingNote || !newNote.trim()}
                    className="px-4 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
                  >
                    {savingNote ? 'Saving...' : 'Save note'}
                  </button>
                </div>
              </form>

              {loading ? (
                <div className="space-y-3 pt-2">
                  {[0, 1].map((i) => (
                    <div key={i} className="h-16 bg-slate-100 rounded-md animate-pulse" />
                  ))}
                </div>
              ) : notes.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center border-t border-slate-200">
                  No notes yet. Each note you add stays saved with its timestamp.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 border-t border-slate-200">
                  {notes.map((note) => {
                    const isEditing = editingNoteId === note.id;
                    const isConfirmingDelete = confirmDeleteNoteId === note.id;
                    return (
                      <li key={note.id} className="py-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <time className="text-xs text-slate-500 tabular-nums">
                            {formatFullDateTime(note.created_at)}
                            {note.updated_at !== note.created_at ? ' · edited' : ''}
                          </time>

                          {!isEditing && (
                            <div className="flex items-center gap-1">
                              {isConfirmingDelete ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteNote(note.id)}
                                    className="text-xs font-medium text-red-700 hover:underline px-1"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteNoteId(null)}
                                    className="text-xs text-slate-500 hover:underline px-1"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingNoteId(note.id);
                                      setEditingNoteBody(note.body);
                                    }}
                                    aria-label="Edit note"
                                    className="p-1 text-slate-400 hover:text-slate-700 rounded"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteNoteId(note.id)}
                                    aria-label="Delete note"
                                    className="p-1 text-slate-400 hover:text-red-700 rounded"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        {isEditing ? (
                          <div className="space-y-2">
                            <textarea
                              rows={3}
                              maxLength={4000}
                              autoFocus
                              value={editingNoteBody}
                              onChange={(e) => setEditingNoteBody(e.target.value)}
                              className="w-full p-2.5 text-sm text-slate-900 bg-white border border-emerald-900 rounded-md focus:outline-none"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingNoteId(null)}
                                className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveEdit(note.id)}
                                className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md"
                              >
                                Update
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-sm leading-6 text-slate-800 whitespace-pre-wrap break-words">
                            {note.body}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : activeTab === 'whatsapp' ? (
            loading ? (
              <div className="space-y-3 pt-2">
                {[0, 1].map((i) => (
                  <div key={i} className="h-16 bg-slate-100 rounded-md animate-pulse" />
                ))}
              </div>
            ) : logs.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center border-t border-slate-200">
                No WhatsApp messages logged yet. Opening or copying a message from the WhatsApp
                dialog records it here.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 border-t border-slate-200">
                {logs.map((log) => (
                  <li key={log.id} className="py-3.5 space-y-1">
                    <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                      <span className="tabular-nums">{formatFullDateTime(log.created_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{log.status}</span>
                      {log.template_title && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{log.template_title}</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm leading-6 text-slate-800 whitespace-pre-wrap break-words">
                      {log.message_body}
                    </p>
                  </li>
                ))}
              </ul>
            )
          ) : loading ? (
            <div className="space-y-3 pt-2">
              {[0, 1].map((i) => (
                <div key={i} className="h-16 bg-slate-100 rounded-md animate-pulse" />
              ))}
            </div>
          ) : emailLogs.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center border-t border-slate-200">
              No emails logged yet. Opening Gmail, your Mail app, or copying an email from the Mail
              dialog records it here.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 border-t border-slate-200">
              {emailLogs.map((log) => (
                <li key={log.id} className="py-3.5 space-y-1">
                  <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                    <span className="tabular-nums">{formatFullDateTime(log.created_at)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{EMAIL_CHANNEL_LABEL[log.channel]}</span>
                    {log.template_title && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{log.template_title}</span>
                      </>
                    )}
                  </div>
                  {log.subject && (
                    <p className="text-xs font-semibold text-slate-900">{log.subject}</p>
                  )}
                  <p className="text-sm leading-6 text-slate-800 whitespace-pre-wrap break-words">
                    {log.message_body}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
