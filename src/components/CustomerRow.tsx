import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  MessageCircle,
  MessageSquare,
  PackageCheck,
  PhoneCall,
  Trash2,
} from 'lucide-react';
import {
  LEAD_STATUSES,
  STATUS_MAP,
  type Customer,
  type CustomerStatus,
  type UpdateCustomerInput,
} from '../types/crm';
import {
  buildTelUrl,
  formatINR,
  formatNextCallDisplay,
  formatShortDateTime,
  parseAdvanceAmount,
  toLocalDateTimeInputValue,
} from '../lib/format';

interface CustomerRowProps {
  customer: Customer;
  highlighted: boolean;
  categorySuggestionsId: string;
  onUpdate: (id: string, patch: UpdateCustomerInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenNotes: (customer: Customer) => void;
  onOpenWhatsApp: (customer: Customer) => void;
  onDeliver: (customer: Customer) => void;
}

export function CustomerRow({
  customer,
  highlighted,
  categorySuggestionsId,
  onUpdate,
  onDelete,
  onOpenNotes,
  onOpenWhatsApp,
  onDeliver,
}: CustomerRowProps) {
  const [nameDraft, setNameDraft] = useState(customer.name);
  const [categoryDraft, setCategoryDraft] = useState(customer.category);
  const [advanceDraft, setAdvanceDraft] = useState(
    customer.advance_amount > 0 ? String(customer.advance_amount) : '',
  );
  const [editingAdvance, setEditingAdvance] = useState(false);
  const [editingLastCall, setEditingLastCall] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNameDraft(customer.name);
  }, [customer.name]);

  useEffect(() => {
    setCategoryDraft(customer.category);
  }, [customer.category]);

  useEffect(() => {
    if (!editingAdvance) {
      setAdvanceDraft(customer.advance_amount > 0 ? String(customer.advance_amount) : '');
    }
  }, [customer.advance_amount, editingAdvance]);

  const statusMeta = STATUS_MAP[customer.status];
  const isAdvanceEditable = customer.status === 'advance';
  const canDeliver = customer.status === 'advance' && customer.advance_amount > 0;
  const nextCall = formatNextCallDisplay(customer.next_followup_at);

  async function commitPatch(patch: UpdateCustomerInput) {
    setSaving(true);
    try {
      await onUpdate(customer.id, patch);
    } finally {
      setSaving(false);
    }
  }

  function handleNameBlur() {
    const trimmed = nameDraft.trim();
    if (trimmed !== customer.name) {
      void commitPatch({ name: trimmed });
    }
  }

  function handleCategoryBlur() {
    const trimmed = categoryDraft.trim();
    if (trimmed !== customer.category) {
      void commitPatch({ category: trimmed });
    }
  }

  function handleAdvanceBlur() {
    setEditingAdvance(false);
    const parsed = parseAdvanceAmount(advanceDraft);
    if (!parsed.valid) {
      setAdvanceDraft(customer.advance_amount > 0 ? String(customer.advance_amount) : '');
      return;
    }
    if (parsed.value !== customer.advance_amount) {
      void commitPatch({ advance_amount: parsed.value });
    }
  }

  async function handleCopyPhone() {
    try {
      await navigator.clipboard.writeText(customer.phone_e164);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 1500);
    } catch {
      // Clipboard unavailable.
    }
  }

  return (
    <tr
      className={`group border-b border-emerald-900/10 last:border-b-0 transition-colors ${
        highlighted ? 'bg-amber-50/80' : 'hover:bg-emerald-900/[0.03]'
      } ${saving ? 'opacity-80' : ''}`}
    >
      {/* Phone & optional name */}
      <td className="py-2.5 pl-4 pr-3 align-top whitespace-nowrap min-w-[210px]">
        <div className="flex items-center gap-1.5">
          <a
            href={buildTelUrl(customer.phone_e164)}
            className="text-sm font-medium text-slate-900 hover:text-emerald-900 tabular-nums"
          >
            {customer.phone_display}
          </a>
          <button
            type="button"
            onClick={handleCopyPhone}
            title="Copy phone number"
            aria-label={`Copy ${customer.phone_display}`}
            className="p-1 text-slate-400 hover:text-slate-700 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity rounded"
          >
            {copiedPhone ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
        <input
          type="text"
          maxLength={120}
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={handleNameBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          placeholder="Add name"
          aria-label={`Name for ${customer.phone_display}`}
          className="mt-0.5 w-full max-w-[190px] text-xs text-slate-600 placeholder:text-slate-400 bg-transparent border border-transparent hover:border-slate-200 focus:border-emerald-900 focus:bg-white rounded px-1 -ml-1 py-0.5 focus:outline-none truncate"
        />
      </td>

      {/* Category (manual typing) */}
      <td className="py-2.5 px-3 align-top min-w-[155px]">
        <input
          type="text"
          maxLength={80}
          list={categorySuggestionsId}
          value={categoryDraft}
          onChange={(e) => setCategoryDraft(e.target.value)}
          onBlur={handleCategoryBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          placeholder="Type category"
          aria-label={`Category for ${customer.phone_display}`}
          className="w-full h-8 text-sm text-slate-800 placeholder:text-slate-400 bg-transparent border border-transparent hover:border-slate-200 focus:border-emerald-900 focus:bg-white rounded px-2 -ml-2 focus:outline-none"
        />
      </td>

      {/* Last call */}
      <td className="py-2.5 px-3 align-top whitespace-nowrap min-w-[175px]">
        {editingLastCall ? (
          <input
            type="datetime-local"
            autoFocus
            defaultValue={toLocalDateTimeInputValue(customer.last_call_at)}
            onBlur={(e) => {
              setEditingLastCall(false);
              const val = e.target.value;
              const nextIso = val ? new Date(val).toISOString() : null;
              if (nextIso !== customer.last_call_at) {
                void commitPatch({ last_call_at: nextIso });
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditingLastCall(false);
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
            aria-label={`Last call date and time for ${customer.phone_display}`}
            className="h-8 text-xs text-slate-900 bg-white border border-emerald-900 rounded px-1.5 focus:outline-none"
          />
        ) : (
          <div className="flex flex-col items-start gap-0.5">
            <button
              type="button"
              onClick={() => setEditingLastCall(true)}
              title="Click to edit last call date and time"
              className={`text-xs tabular-nums text-left hover:underline ${
                customer.last_call_at ? 'text-slate-900' : 'text-slate-400'
              }`}
            >
              {formatShortDateTime(customer.last_call_at)}
            </button>
            <button
              type="button"
              onClick={() => void commitPatch({ last_call_at: new Date().toISOString() })}
              title="Record call now and schedule next follow-up"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:text-emerald-950 transition-colors py-0.5 rounded hover:bg-emerald-900/5 -ml-1 px-1"
            >
              <PhoneCall className="w-3 h-3" />
              <span>Called now</span>
            </button>
          </div>
        )}
      </td>

      {/* Next call (auto-scheduled on call, manually editable) */}
      <td className="py-2.5 px-3 align-top whitespace-nowrap min-w-[140px]">
        {customer.status === 'confirmed' || customer.status === 'not_interested' ? (
          customer.next_followup_at ? (
            <div className="flex items-start justify-between gap-1.5">
              <label className="relative inline-flex flex-col cursor-pointer">
                <span className="text-xs tabular-nums text-slate-700 hover:underline">
                  {nextCall.primary}
                </span>
                {nextCall.hint && (
                  <span className="text-[11px] text-slate-500">{nextCall.hint}</span>
                )}
                <input
                  type="date"
                  value={customer.next_followup_at}
                  onChange={(e) =>
                    void commitPatch({ next_followup_at: e.target.value || null })
                  }
                  aria-label={`Next call date for ${customer.phone_display}`}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </label>
              <button
                type="button"
                onClick={() => void commitPatch({ next_followup_at: null })}
                title="Clear next call date"
                className="text-xs text-slate-400 hover:text-slate-700 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 px-1"
              >
                ×
              </button>
            </div>
          ) : (
            <label className="relative inline-flex items-center h-8 cursor-pointer">
              <span className="text-sm text-slate-300 group-hover:hidden">—</span>
              <span className="hidden group-hover:inline text-xs text-slate-400 hover:text-slate-600">
                Set date
              </span>
              <input
                type="date"
                value=""
                onChange={(e) =>
                  void commitPatch({ next_followup_at: e.target.value || null })
                }
                aria-label={`Next call date for ${customer.phone_display}`}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              />
            </label>
          )
        ) : (
          <div className="flex items-start gap-1.5">
            <label className="relative inline-flex flex-col cursor-pointer">
              <span
                className={`text-xs tabular-nums hover:underline ${
                  nextCall.state === 'overdue'
                    ? 'text-red-700 font-semibold'
                    : nextCall.state === 'today'
                      ? 'text-amber-700 font-semibold'
                      : nextCall.state === 'upcoming'
                        ? 'text-slate-900 font-medium'
                        : 'text-slate-400 font-sans hover:text-slate-600'
                }`}
              >
                {nextCall.primary}
              </span>
              {nextCall.hint && (
                <span
                  className={`text-[11px] ${
                    nextCall.state === 'overdue'
                      ? 'text-red-600'
                      : nextCall.state === 'today'
                        ? 'text-amber-700/80'
                        : 'text-slate-500'
                  }`}
                >
                  {nextCall.hint}
                </span>
              )}
              <input
                type="date"
                value={customer.next_followup_at ?? ''}
                onChange={(e) => {
                  const val = e.target.value || null;
                  if (val !== customer.next_followup_at) {
                    void commitPatch({ next_followup_at: val });
                  }
                }}
                aria-label={`Next call date for ${customer.phone_display}`}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              />
            </label>
            {customer.next_followup_at && (
              <button
                type="button"
                onClick={() => void commitPatch({ next_followup_at: null })}
                title="Clear next call date"
                className="text-xs text-slate-400 hover:text-slate-700 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 px-1"
              >
                ×
              </button>
            )}
          </div>
        )}
      </td>

      {/* Status selector (unboxed, semantic text + explicit label) */}
      <td className="py-2.5 px-3 align-top whitespace-nowrap min-w-[145px]">
        <select
          value={customer.status}
          onChange={(e) => {
            const nextStatus = e.target.value as CustomerStatus;
            void commitPatch({ status: nextStatus });
            if (nextStatus === 'advance' && customer.advance_amount === 0) {
              setEditingAdvance(true);
            }
          }}
          aria-label={`Status for ${customer.phone_display}`}
          className={`h-8 text-sm font-medium bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-900 focus:bg-white rounded px-1.5 -ml-1.5 focus:outline-none ${statusMeta.textClass}`}
        >
          {LEAD_STATUSES.map((s) => (
            <option key={s.value} value={s.value} className="text-slate-900 font-normal">
              {s.label}
            </option>
          ))}
        </select>
      </td>

      {/* Advance amount (INR) */}
      <td className="py-2.5 px-3 align-top text-right whitespace-nowrap min-w-[125px]">
        {isAdvanceEditable || editingAdvance ? (
          editingAdvance ? (
            <div className="inline-flex items-center h-8 w-28 bg-white border border-emerald-900 rounded px-2 ml-auto">
              <span className="text-xs text-slate-500 mr-1">₹</span>
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                value={advanceDraft}
                onChange={(e) => setAdvanceDraft(e.target.value)}
                onBlur={handleAdvanceBlur}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  if (e.key === 'Escape') {
                    setAdvanceDraft(
                      customer.advance_amount > 0 ? String(customer.advance_amount) : '',
                    );
                    setEditingAdvance(false);
                  }
                }}
                placeholder="0"
                aria-label={`Advance amount in INR for ${customer.phone_display}`}
                className="w-full text-right text-sm text-slate-900 bg-transparent focus:outline-none tabular-nums"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setEditingAdvance(true)}
              className={`h-8 px-2 -mr-2 rounded text-sm tabular-nums border border-transparent hover:border-slate-300 transition-colors ${
                customer.advance_amount > 0
                  ? 'text-slate-900 font-medium'
                  : 'text-emerald-900 underline decoration-dotted underline-offset-4 text-xs font-sans'
              }`}
            >
              {customer.advance_amount > 0 ? formatINR(customer.advance_amount) : 'Enter ₹'}
            </button>
          )
        ) : customer.advance_amount > 0 ? (
          <span
            title="Previously recorded advance"
            className="inline-flex items-center h-8 text-xs text-slate-400 tabular-nums"
          >
            {formatINR(customer.advance_amount)}
          </span>
        ) : (
          <span className="inline-flex items-center h-8 text-sm text-slate-300">—</span>
        )}
      </td>

      {/* Notes preview & trigger */}
      <td className="py-2.5 px-3 align-top min-w-[220px] max-w-[300px]">
        <button
          type="button"
          onClick={() => onOpenNotes(customer)}
          className="w-full text-left rounded px-2 -ml-2 py-1 hover:bg-slate-200/50 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-900"
        >
          {customer.notes_count > 0 && customer.latest_note ? (
            <>
              <p className="text-sm text-slate-800 truncate">{customer.latest_note}</p>
              <p className="mt-0.5 text-xs text-slate-500 flex items-center gap-1.5 tabular-nums">
                <MessageSquare className="w-3 h-3 shrink-0" />
                <span>
                  {customer.notes_count} {customer.notes_count === 1 ? 'note' : 'notes'}
                </span>
                {customer.latest_note_at && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDateTime(customer.latest_note_at)}</span>
                  </>
                )}
              </p>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 group-hover:text-slate-600 h-6">
              <MessageSquare className="w-3.5 h-3.5" />
              Add note
            </span>
          )}
        </button>
      </td>

      {/* Deliver, WhatsApp & Delete (leads only — no Mail/Gmail here) */}
      <td className="py-2.5 pl-2 pr-4 align-top text-right whitespace-nowrap min-w-[140px]">
        {confirmDelete ? (
          <div className="inline-flex items-center gap-1.5 h-8 text-xs">
            <span className="text-slate-600">Delete?</span>
            <button
              type="button"
              onClick={() => void onDelete(customer.id)}
              className="px-2 py-1 font-medium text-white bg-red-700 hover:bg-red-800 rounded"
            >
              Yes
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-2 py-1 text-slate-700 hover:bg-slate-200/70 rounded"
            >
              No
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center justify-end gap-1.5 h-8">
            {canDeliver && (
              <button
                type="button"
                onClick={() => onDeliver(customer)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                Deliver
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenWhatsApp(customer)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-900 border border-slate-200 bg-white hover:border-emerald-900 hover:bg-emerald-900/5 rounded-md transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              title="Delete lead"
              aria-label={`Delete ${customer.phone_display}`}
              className="p-1.5 text-slate-400 hover:text-red-700 rounded-md transition-colors opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

export function CustomerCardMobile({
  customer,
  highlighted,
  categorySuggestionsId,
  onUpdate,
  onDelete,
  onOpenNotes,
  onOpenWhatsApp,
  onDeliver,
}: CustomerRowProps) {
  const [categoryDraft, setCategoryDraft] = useState(customer.category);
  const [advanceDraft, setAdvanceDraft] = useState(
    customer.advance_amount > 0 ? String(customer.advance_amount) : '',
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setCategoryDraft(customer.category);
  }, [customer.category]);

  useEffect(() => {
    setAdvanceDraft(customer.advance_amount > 0 ? String(customer.advance_amount) : '');
  }, [customer.advance_amount]);

  const statusMeta = STATUS_MAP[customer.status];
  const isAdvanceEditable = customer.status === 'advance';
  const canDeliver = customer.status === 'advance' && customer.advance_amount > 0;
  const nextCall = formatNextCallDisplay(customer.next_followup_at);

  return (
    <div
      className={`p-4 border-b border-slate-200 last:border-b-0 space-y-3 ${
        highlighted ? 'bg-amber-50/70' : 'bg-white'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <a
            href={buildTelUrl(customer.phone_e164)}
            className="text-base font-medium text-slate-900 tabular-nums"
          >
            {customer.phone_display}
          </a>
          {customer.name && <p className="text-sm text-slate-600 truncate">{customer.name}</p>}
        </div>

        <select
          value={customer.status}
          onChange={(e) => void onUpdate(customer.id, { status: e.target.value as CustomerStatus })}
          aria-label={`Status for ${customer.phone_display}`}
          className={`h-9 px-2 text-sm font-medium bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-emerald-900 ${statusMeta.textClass}`}
        >
          {LEAD_STATUSES.map((s) => (
            <option key={s.value} value={s.value} className="text-slate-900 font-normal">
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="block text-xs text-slate-500 mb-1">Category</label>
          <input
            type="text"
            maxLength={80}
            list={categorySuggestionsId}
            value={categoryDraft}
            onChange={(e) => setCategoryDraft(e.target.value)}
            onBlur={() => {
              const trimmed = categoryDraft.trim();
              if (trimmed !== customer.category) void onUpdate(customer.id, { category: trimmed });
            }}
            placeholder="Type category"
            className="w-full h-9 px-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-500 mb-1">Advance (₹)</label>
          {isAdvanceEditable ? (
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
                    void onUpdate(customer.id, { advance_amount: parsed.value });
                  }
                }}
                placeholder="0"
                className="w-full text-sm text-slate-900 bg-transparent focus:outline-none tabular-nums"
              />
            </div>
          ) : (
            <div className="h-9 flex items-center text-sm text-slate-400 tabular-nums">
              {customer.advance_amount > 0 ? formatINR(customer.advance_amount) : '—'}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-emerald-900/10 text-xs">
        <div className="space-y-0.5">
          <span className="block text-[11px] text-slate-500">Last call</span>
          <span className="block text-slate-800 tabular-nums">
            {formatShortDateTime(customer.last_call_at)}
          </span>
          <button
            type="button"
            onClick={() => void onUpdate(customer.id, { last_call_at: new Date().toISOString() })}
            className="text-emerald-900 font-medium underline underline-offset-2"
          >
            Called now
          </button>
        </div>
        <div className="space-y-0.5">
          <span className="block text-[11px] text-slate-500">Next call</span>
          <label className="relative inline-flex flex-col cursor-pointer">
            <span
              className={`tabular-nums ${
                nextCall.state === 'overdue'
                  ? 'text-red-700 font-semibold'
                  : nextCall.state === 'today'
                    ? 'text-amber-700 font-semibold'
                    : nextCall.state === 'upcoming'
                      ? 'text-slate-900 font-medium'
                      : 'text-slate-400 font-sans'
              }`}
            >
              {nextCall.primary}
            </span>
            {nextCall.hint && (
              <span
                className={`text-[11px] ${
                  nextCall.state === 'overdue'
                    ? 'text-red-600'
                    : nextCall.state === 'today'
                      ? 'text-amber-700/80'
                      : 'text-slate-500'
                }`}
              >
                {nextCall.hint}
              </span>
            )}
            <input
              type="date"
              value={customer.next_followup_at ?? ''}
              onChange={(e) =>
                void onUpdate(customer.id, { next_followup_at: e.target.value || null })
              }
              aria-label={`Next call date for ${customer.phone_display}`}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => onOpenNotes(customer)}
          className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md truncate"
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {customer.notes_count > 0
              ? `${customer.notes_count} ${customer.notes_count === 1 ? 'note' : 'notes'}`
              : 'Add note'}
          </span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {confirmDelete ? (
            <>
              <button
                type="button"
                onClick={() => void onDelete(customer.id)}
                className="h-10 px-3 text-xs font-medium text-white bg-red-700 rounded-md"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="h-10 px-2.5 text-xs text-slate-600"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              {canDeliver && (
                <button
                  type="button"
                  onClick={() => onDeliver(customer)}
                  className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium text-white bg-emerald-900 rounded-md whitespace-nowrap"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  Deliver
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenWhatsApp(customer)}
                className={`inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium rounded-md whitespace-nowrap ${
                  canDeliver
                    ? 'text-emerald-900 bg-white border border-slate-200'
                    : 'text-white bg-emerald-900'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label={`Delete ${customer.phone_display}`}
                className="h-10 w-10 inline-flex items-center justify-center text-slate-400 hover:text-red-700 border border-slate-200 rounded-md"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
