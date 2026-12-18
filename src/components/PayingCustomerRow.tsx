import { useEffect, useState, type FormEvent, type RefObject } from 'react';
import {
  Check,
  Copy,
  Mail,
  MessageCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  SUBSCRIPTION_PRESETS,
  type CreateCustomerInput,
  type Customer,
  type UpdateCustomerInput,
} from '../types/crm';
import {
  addDaysToDateString,
  buildTelUrl,
  diffCalendarDays,
  formatCalendarDate,
  formatINR,
  formatShortDateTime,
  getSubscriptionStatus,
  getTodayDateString,
  isValidCalendarDate,
  isValidEmail,
  normalizeIndianPhone,
  parseAdvanceAmount,
} from '../lib/format';
import { CrmError } from '../lib/crmRepository';

interface PayingCustomerRowProps {
  customer: Customer;
  highlighted: boolean;
  categorySuggestionsId: string;
  onUpdate: (id: string, patch: UpdateCustomerInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenNotes: (customer: Customer) => void;
  onOpenWhatsApp: (customer: Customer) => void;
  onOpenEmail: (customer: Customer) => void;
  onStartOrRenew: (customer: Customer, mode: 'start' | 'renew') => void;
}

export function PayingCustomerRow({
  customer,
  highlighted,
  categorySuggestionsId,
  onUpdate,
  onDelete,
  onOpenNotes,
  onOpenWhatsApp,
  onOpenEmail,
  onStartOrRenew,
}: PayingCustomerRowProps) {
  const [nameDraft, setNameDraft] = useState(customer.name);
  const [emailDraft, setEmailDraft] = useState(customer.email);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [categoryDraft, setCategoryDraft] = useState(customer.category);
  const [priceDraft, setPriceDraft] = useState(
    customer.subscription_price > 0 ? String(customer.subscription_price) : '',
  );
  const [editingPrice, setEditingPrice] = useState(false);
  const [startDraft, setStartDraft] = useState(customer.subscription_start_at ?? '');
  const [renewDraft, setRenewDraft] = useState(customer.subscription_renews_at ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNameDraft(customer.name);
  }, [customer.name]);

  useEffect(() => {
    setEmailDraft(customer.email);
    setEmailError(null);
  }, [customer.email]);

  useEffect(() => {
    setCategoryDraft(customer.category);
  }, [customer.category]);

  useEffect(() => {
    if (!editingPrice) {
      setPriceDraft(customer.subscription_price > 0 ? String(customer.subscription_price) : '');
    }
  }, [customer.subscription_price, editingPrice]);

  useEffect(() => {
    setStartDraft(customer.subscription_start_at ?? '');
  }, [customer.subscription_start_at]);

  useEffect(() => {
    setRenewDraft(customer.subscription_renews_at ?? '');
  }, [customer.subscription_renews_at]);

  const sub = getSubscriptionStatus(customer);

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

  function handleEmailBlur() {
    const trimmed = emailDraft.trim();
    if (trimmed === customer.email) {
      setEmailError(null);
      return;
    }
    if (trimmed && !isValidEmail(trimmed)) {
      setEmailError('Invalid email');
      return;
    }
    setEmailError(null);
    void commitPatch({ email: trimmed });
  }

  function handleCategoryBlur() {
    const trimmed = categoryDraft.trim();
    if (trimmed !== customer.category) {
      void commitPatch({ category: trimmed });
    }
  }

  function handlePriceBlur() {
    setEditingPrice(false);
    const parsed = parseAdvanceAmount(priceDraft);
    if (!parsed.valid) {
      setPriceDraft(customer.subscription_price > 0 ? String(customer.subscription_price) : '');
      return;
    }
    if (parsed.value !== customer.subscription_price) {
      void commitPatch({ subscription_price: parsed.value });
    }
  }

  function handleStartDateChange(nextStart: string) {
    const val = nextStart || null;
    if (val === customer.subscription_start_at) return;
    const patch: UpdateCustomerInput = { subscription_start_at: val };
    if (val && customer.subscription_days > 0) {
      patch.subscription_renews_at = addDaysToDateString(val, customer.subscription_days);
    }
    void commitPatch(patch);
  }

  function handleRenewalDateChange(nextRenew: string) {
    const val = nextRenew || null;
    if (val === customer.subscription_renews_at) return;
    const patch: UpdateCustomerInput = { subscription_renews_at: val };
    if (val && customer.subscription_start_at) {
      const gap = diffCalendarDays(customer.subscription_start_at, val);
      if (gap >= 1 && gap <= 3650) {
        patch.subscription_days = gap;
      }
    }
    void commitPatch(patch);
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
      {/* Customer: Phone, Name, Email */}
      <td className="py-2.5 pl-4 pr-3 align-top min-w-[225px]">
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <a
            href={buildTelUrl(customer.phone_e164)}
            className="text-sm font-medium text-slate-900 hover:text-emerald-900 tabular-nums"
          >
            {customer.phone_display}
          </a>
          <button
            type="button"
            onClick={() => void handleCopyPhone()}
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
          className="mt-0.5 block w-full max-w-[205px] text-xs text-slate-700 placeholder:text-slate-400 bg-transparent border border-transparent hover:border-slate-200 focus:border-emerald-900 focus:bg-white rounded px-1 -ml-1 py-0.5 focus:outline-none truncate"
        />
        <input
          type="email"
          maxLength={254}
          value={emailDraft}
          onChange={(e) => {
            setEmailDraft(e.target.value);
            if (emailError) setEmailError(null);
          }}
          onBlur={handleEmailBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') {
              setEmailDraft(customer.email);
              setEmailError(null);
              (e.target as HTMLInputElement).blur();
            }
          }}
          placeholder="Add email"
          aria-label={`Email for ${customer.phone_display}`}
          className={`block w-full max-w-[205px] text-xs placeholder:text-slate-400 bg-transparent border rounded px-1 -ml-1 py-0.5 focus:outline-none truncate ${
            emailError
              ? 'border-red-400 text-red-700 bg-red-50/40'
              : 'text-slate-500 border-transparent hover:border-slate-200 focus:border-emerald-900 focus:bg-white focus:text-slate-900'
          }`}
        />
        {emailError && <span className="block text-[11px] text-red-700">{emailError}</span>}
      </td>

      {/* Category */}
      <td className="py-2.5 px-3 align-top min-w-[140px]">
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

      {/* Plan price & days */}
      <td className="py-2.5 px-3 align-top whitespace-nowrap min-w-[125px]">
        {editingPrice ? (
          <div className="inline-flex items-center h-8 w-28 bg-white border border-emerald-900 rounded px-2">
            <span className="text-xs text-slate-500 mr-1">₹</span>
            <input
              type="text"
              inputMode="decimal"
              autoFocus
              value={priceDraft}
              onChange={(e) => setPriceDraft(e.target.value)}
              onBlur={handlePriceBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') {
                  setPriceDraft(
                    customer.subscription_price > 0 ? String(customer.subscription_price) : '',
                  );
                  setEditingPrice(false);
                }
              }}
              placeholder="0"
              aria-label={`Subscription price for ${customer.phone_display}`}
              className="w-full text-sm text-slate-900 bg-transparent focus:outline-none tabular-nums"
            />
          </div>
        ) : (
          <div className="flex flex-col items-start">
            <button
              type="button"
              onClick={() => setEditingPrice(true)}
              className={`h-7 px-1.5 -ml-1.5 rounded text-sm tabular-nums border border-transparent hover:border-slate-300 transition-colors ${
                customer.subscription_price > 0
                  ? 'text-slate-900 font-semibold'
                  : 'text-emerald-900 underline decoration-dotted underline-offset-4 text-xs'
              }`}
            >
              {customer.subscription_price > 0
                ? formatINR(customer.subscription_price)
                : 'Set ₹'}
            </button>
            <span className="text-xs text-slate-500 tabular-nums">
              {customer.subscription_days > 0 ? `${customer.subscription_days} days` : 'No period'}
            </span>
          </div>
        )}
      </td>

      {/* Start date */}
      <td className="py-2.5 px-3 align-top whitespace-nowrap min-w-[148px]">
        <label className="inline-flex items-center">
          <input
            type="date"
            min="1970-01-01"
            max="2100-12-31"
            value={startDraft}
            onChange={(e) => {
              const next = e.target.value;
              setStartDraft(next);
              if (next === '' || isValidCalendarDate(next)) {
                handleStartDateChange(next);
              }
            }}
            onBlur={() => {
              if (startDraft && !isValidCalendarDate(startDraft)) {
                setStartDraft(customer.subscription_start_at ?? '');
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setStartDraft(customer.subscription_start_at ?? '');
                (e.target as HTMLInputElement).blur();
              }
            }}
            title="Set start date (recalculates renewal date)"
            aria-label={`Subscription start date for ${customer.phone_display}`}
            className={`h-8 w-[138px] px-2 -ml-2 text-xs bg-transparent border border-slate-200/80 hover:border-emerald-900/50 focus:border-emerald-900 focus:bg-white rounded tabular-nums cursor-pointer focus:outline-none ${
              startDraft ? 'text-slate-800' : 'text-slate-400'
            }`}
          />
        </label>
      </td>

      {/* Renewal date */}
      <td className="py-2.5 px-3 align-top whitespace-nowrap min-w-[148px]">
        <label className="inline-flex items-center">
          <input
            type="date"
            min="1970-01-01"
            max="2100-12-31"
            value={renewDraft}
            onChange={(e) => {
              const next = e.target.value;
              setRenewDraft(next);
              if (next === '' || isValidCalendarDate(next)) {
                handleRenewalDateChange(next);
              }
            }}
            onBlur={() => {
              if (renewDraft && !isValidCalendarDate(renewDraft)) {
                setRenewDraft(customer.subscription_renews_at ?? '');
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setRenewDraft(customer.subscription_renews_at ?? '');
                (e.target as HTMLInputElement).blur();
              }
            }}
            title="Set renewal date"
            aria-label={`Subscription renewal date for ${customer.phone_display}`}
            className={`h-8 w-[138px] px-2 -ml-2 text-xs bg-transparent border border-slate-200/80 hover:border-emerald-900/50 focus:border-emerald-900 focus:bg-white rounded tabular-nums cursor-pointer focus:outline-none ${
              renewDraft
                ? sub.state === 'expired'
                  ? 'text-red-700 font-medium'
                  : sub.state === 'renewing_soon'
                    ? 'text-amber-700 font-medium'
                    : 'text-slate-900 font-medium'
                : 'text-slate-400'
            }`}
          />
        </label>
      </td>

      {/* Countdown */}
      <td className="py-2.5 px-3 align-top whitespace-nowrap min-w-[130px]">
        {sub.state === 'none' ? (
          <button
            type="button"
            onClick={() => onStartOrRenew(customer, 'start')}
            className="h-8 px-2.5 text-xs font-medium text-emerald-900 border border-emerald-900/30 bg-[#0F5132]/[0.05] hover:bg-[#0F5132]/[0.1] rounded-md transition-colors whitespace-nowrap"
          >
            Start plan
          </button>
        ) : (
          <div className="flex flex-col pt-0.5">
            <span
              className={`text-xs font-semibold tabular-nums ${
                sub.state === 'expired'
                  ? 'text-red-700'
                  : sub.state === 'renewing_soon'
                    ? 'text-amber-700'
                    : 'text-emerald-900'
              }`}
            >
              {sub.primary}
            </span>
            {sub.hint && (
              <span
                className={`text-[11px] tabular-nums ${
                  sub.state === 'expired'
                    ? 'text-red-600'
                    : sub.state === 'renewing_soon'
                      ? 'text-amber-700/80'
                      : 'text-slate-500'
                }`}
              >
                {sub.hint}
              </span>
            )}
          </div>
        )}
      </td>

      {/* Notes preview */}
      <td className="py-2.5 px-3 align-top min-w-[190px] max-w-[260px]">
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

      {/* Actions: Renew, WhatsApp, Mail, Delete */}
      <td className="py-2.5 pl-2 pr-4 align-top text-right whitespace-nowrap min-w-[235px]">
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
            {sub.state !== 'none' && (
              <button
                type="button"
                onClick={() => onStartOrRenew(customer, 'renew')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sub.state === 'expired' || sub.state === 'renewing_soon'
                    ? 'text-white bg-emerald-900 hover:bg-emerald-950'
                    : 'text-emerald-900 border border-slate-200 bg-white hover:border-emerald-900 hover:bg-emerald-900/5'
                }`}
              >
                <RefreshCw className="w-3 h-3" />
                Renew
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
              onClick={() => onOpenEmail(customer)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 border border-slate-200 bg-white hover:border-emerald-900 hover:text-emerald-900 hover:bg-emerald-900/5 rounded-md transition-colors whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5" />
              Mail
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              title="Delete customer"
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

export function PayingCustomerCardMobile({
  customer,
  highlighted,
  categorySuggestionsId,
  onUpdate,
  onDelete,
  onOpenNotes,
  onOpenWhatsApp,
  onOpenEmail,
  onStartOrRenew,
}: PayingCustomerRowProps) {
  const [categoryDraft, setCategoryDraft] = useState(customer.category);
  const [emailDraft, setEmailDraft] = useState(customer.email);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [startDraft, setStartDraft] = useState(customer.subscription_start_at ?? '');
  const [renewDraft, setRenewDraft] = useState(customer.subscription_renews_at ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setCategoryDraft(customer.category);
  }, [customer.category]);

  useEffect(() => {
    setEmailDraft(customer.email);
    setEmailError(null);
  }, [customer.email]);

  useEffect(() => {
    setStartDraft(customer.subscription_start_at ?? '');
  }, [customer.subscription_start_at]);

  useEffect(() => {
    setRenewDraft(customer.subscription_renews_at ?? '');
  }, [customer.subscription_renews_at]);

  const sub = getSubscriptionStatus(customer);

  return (
    <div
      className={`p-4 border-b border-emerald-900/10 last:border-b-0 space-y-3 ${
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
          {customer.name && <p className="text-sm text-slate-700 truncate">{customer.name}</p>}
        </div>

        <div className="text-right shrink-0">
          {sub.state === 'none' ? (
            <button
              type="button"
              onClick={() => onStartOrRenew(customer, 'start')}
              className="h-8 px-2.5 text-xs font-medium text-emerald-900 border border-emerald-900/30 bg-[#0F5132]/[0.05] rounded-md"
            >
              Start plan
            </button>
          ) : (
            <>
              <div
                className={`text-xs font-semibold tabular-nums ${
                  sub.state === 'expired'
                    ? 'text-red-700'
                    : sub.state === 'renewing_soon'
                      ? 'text-amber-700'
                      : 'text-emerald-900'
                }`}
              >
                {sub.primary}
              </div>
              {sub.hint && (
                <div
                  className={`text-[11px] tabular-nums ${
                    sub.state === 'expired'
                      ? 'text-red-600'
                      : sub.state === 'renewing_soon'
                        ? 'text-amber-700/80'
                        : 'text-slate-500'
                  }`}
                >
                  {sub.hint}
                </div>
              )}
            </>
          )}
        </div>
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
          <label className="block text-xs text-slate-500 mb-1">Email</label>
          <input
            type="email"
            maxLength={254}
            value={emailDraft}
            onChange={(e) => {
              setEmailDraft(e.target.value);
              if (emailError) setEmailError(null);
            }}
            onBlur={() => {
              const trimmed = emailDraft.trim();
              if (trimmed && !isValidEmail(trimmed)) {
                setEmailError('Invalid email');
                return;
              }
              setEmailError(null);
              if (trimmed !== customer.email) void onUpdate(customer.id, { email: trimmed });
            }}
            placeholder="Add email"
            className={`w-full h-9 px-2.5 text-sm bg-slate-50 border rounded-md focus:bg-white focus:outline-none ${
              emailError
                ? 'border-red-400 text-red-700'
                : 'border-slate-200 text-slate-900 focus:border-emerald-900'
            }`}
          />
        </div>
      </div>

      <div className="space-y-2.5 pt-2.5 border-t border-emerald-900/10 text-xs">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] text-slate-500">Plan</span>
          <span className="font-semibold text-slate-900 tabular-nums">
            {customer.subscription_price > 0 ? formatINR(customer.subscription_price) : '—'}
            {customer.subscription_days > 0 && (
              <span className="font-normal text-slate-500"> · {customer.subscription_days} days</span>
            )}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Start date</label>
            <input
              type="date"
              min="1970-01-01"
              max="2100-12-31"
              value={startDraft}
              onChange={(e) => {
                const next = e.target.value;
                setStartDraft(next);
                if (next === '') {
                  if (customer.subscription_start_at !== null) {
                    void onUpdate(customer.id, { subscription_start_at: null });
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
                  void onUpdate(customer.id, patch);
                }
              }}
              onBlur={() => {
                if (startDraft && !isValidCalendarDate(startDraft)) {
                  setStartDraft(customer.subscription_start_at ?? '');
                }
              }}
              aria-label={`Subscription start date for ${customer.phone_display}`}
              className="w-full h-9 px-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900 tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Renewal date</label>
            <input
              type="date"
              min="1970-01-01"
              max="2100-12-31"
              value={renewDraft}
              onChange={(e) => {
                const next = e.target.value;
                setRenewDraft(next);
                if (next === '') {
                  if (customer.subscription_renews_at !== null) {
                    void onUpdate(customer.id, { subscription_renews_at: null });
                  }
                  return;
                }
                if (isValidCalendarDate(next) && next !== customer.subscription_renews_at) {
                  const patch: UpdateCustomerInput = { subscription_renews_at: next };
                  if (customer.subscription_start_at) {
                    const gap = diffCalendarDays(customer.subscription_start_at, next);
                    if (gap >= 1 && gap <= 3650) {
                      patch.subscription_days = gap;
                    }
                  }
                  void onUpdate(customer.id, patch);
                }
              }}
              onBlur={() => {
                if (renewDraft && !isValidCalendarDate(renewDraft)) {
                  setRenewDraft(customer.subscription_renews_at ?? '');
                }
              }}
              aria-label={`Subscription renewal date for ${customer.phone_display}`}
              className={`w-full h-9 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900 tabular-nums ${
                sub.state === 'expired'
                  ? 'text-red-700 font-medium'
                  : sub.state === 'renewing_soon'
                    ? 'text-amber-700 font-medium'
                    : 'text-slate-900 font-medium'
              }`}
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => onOpenNotes(customer)}
          className="inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md"
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
          <span className="tabular-nums">
            {customer.notes_count > 0
              ? `${customer.notes_count} ${customer.notes_count === 1 ? 'note' : 'notes'}`
              : 'Notes'}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {confirmDelete ? (
            <>
              <button
                type="button"
                onClick={() => void onDelete(customer.id)}
                className="h-9 px-3 text-xs font-medium text-white bg-red-700 rounded-md"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="h-9 px-2.5 text-xs text-slate-600"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              {sub.state !== 'none' && (
                <button
                  type="button"
                  onClick={() => onStartOrRenew(customer, 'renew')}
                  className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-white bg-emerald-900 rounded-md"
                >
                  <RefreshCw className="w-3 h-3" />
                  Renew
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenWhatsApp(customer)}
                className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-emerald-900 bg-white border border-slate-200 rounded-md"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </button>
              <button
                type="button"
                onClick={() => onOpenEmail(customer)}
                className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-md"
              >
                <Mail className="w-3.5 h-3.5" />
                Mail
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label={`Delete ${customer.phone_display}`}
                className="h-9 w-9 inline-flex items-center justify-center text-slate-400 hover:text-red-700 border border-slate-200 rounded-md"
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

interface QuickAddCustomerRowProps {
  phoneInputRef: RefObject<HTMLInputElement | null>;
  categorySuggestionsId: string;
  onAdd: (input: CreateCustomerInput) => Promise<void>;
  onHighlightDuplicate?: (phoneE164: string) => void;
}

export function QuickAddCustomerRow({
  phoneInputRef,
  categorySuggestionsId,
  onAdd,
  onHighlightDuplicate,
}: QuickAddCustomerRowProps) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [periodDays, setPeriodDays] = useState<string>('30');
  const [startDate, setStartDate] = useState<string>(() => getTodayDateString());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateE164, setDuplicateE164] = useState<string | null>(null);

  const today = getTodayDateString();
  const previewDaysNum = Number(periodDays) || 0;
  const previewPriceParsed = parseAdvanceAmount(price);
  const showStartPreview =
    previewDaysNum > 0 &&
    isValidCalendarDate(startDate) &&
    ((previewPriceParsed.valid && previewPriceParsed.value > 0) || startDate !== today);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDuplicateE164(null);

    const normalized = normalizeIndianPhone(phone);
    if (!normalized) {
      setError('Enter a valid 10-digit mobile number (or include a country code like +91).');
      phoneInputRef.current?.focus();
      return;
    }

    const cleanEmail = email.trim();
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      setError('Enter a valid email address or leave it blank.');
      return;
    }

    const parsedPrice = parseAdvanceAmount(price);
    if (!parsedPrice.valid) {
      setError('Enter a valid subscription price in INR.');
      return;
    }

    const daysNum = Number(periodDays) || 0;
    const currentToday = getTodayDateString();
    const hasCustomStart = Boolean(startDate) && startDate !== currentToday;
    const hasPlan = daysNum > 0 && (parsedPrice.value > 0 || hasCustomStart);

    if (hasPlan && !isValidCalendarDate(startDate)) {
      setError('Enter a valid start date.');
      return;
    }

    setSubmitting(true);
    try {
      await onAdd({
        phone_e164: normalized.e164,
        phone_display: normalized.display,
        name: name.trim(),
        email: cleanEmail,
        category: category.trim(),
        status: 'confirmed',
        advance_amount: 0,
        delivered_at: hasPlan
          ? new Date(`${startDate}T00:00:00`).toISOString()
          : new Date().toISOString(),
        subscription_price: parsedPrice.value,
        subscription_days: hasPlan ? daysNum : 0,
        subscription_start_at: hasPlan ? startDate : null,
        subscription_renews_at: hasPlan ? addDaysToDateString(startDate, daysNum) : null,
      });

      setPhone('');
      setName('');
      setEmail('');
      setCategory('');
      setPrice('');
      setPeriodDays('30');
      setStartDate(getTodayDateString());
      phoneInputRef.current?.focus();
    } catch (err) {
      if (err instanceof CrmError && err.code === 'DUPLICATE_PHONE') {
        setError(err.message);
        setDuplicateE164(normalized.e164);
      } else {
        setError(err instanceof Error ? err.message : 'Could not add customer.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white/95 border border-emerald-900/15 rounded-md p-3.5 sm:p-4 space-y-2.5"
      aria-label="Add paying customer"
    >
      <div className="flex flex-col sm:grid sm:grid-cols-2 xl:flex xl:flex-row xl:flex-wrap gap-2.5 items-stretch xl:items-center">
        <div className="xl:w-44 shrink-0 flex items-center h-10 bg-slate-50 border border-slate-300 rounded-md focus-within:bg-white focus-within:border-emerald-900 focus-within:ring-2 focus-within:ring-emerald-900/15 overflow-hidden">
          <span className="pl-3 pr-2 text-xs font-medium text-slate-600 border-r border-slate-200 h-full flex items-center select-none tabular-nums">
            +91
          </span>
          <input
            ref={phoneInputRef}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              if (error) setError(null);
              if (duplicateE164) setDuplicateE164(null);
            }}
            placeholder="Phone number"
            aria-label="Customer phone number"
            className="w-full h-full px-2.5 text-sm text-slate-900 bg-transparent placeholder:text-slate-400 focus:outline-none tabular-nums"
          />
        </div>

        <input
          type="text"
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (optional)"
          aria-label="Customer name"
          className="xl:flex-1 xl:min-w-[125px] h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900"
        />

        <input
          type="email"
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email (optional)"
          aria-label="Customer email"
          className="xl:flex-1 xl:min-w-[155px] h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900"
        />

        <input
          type="text"
          maxLength={80}
          list={categorySuggestionsId}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Category"
          aria-label="Category"
          className="xl:w-36 h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900"
        />

        <div className="xl:w-32 shrink-0 flex items-center h-10 bg-slate-50 border border-slate-300 rounded-md focus-within:bg-white focus-within:border-emerald-900 overflow-hidden">
          <span className="pl-2.5 pr-1 text-xs font-medium text-slate-600 select-none">₹</span>
          <input
            type="text"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Plan price"
            aria-label="Subscription price in INR"
            className="w-full h-full pr-2 text-sm text-slate-900 bg-transparent placeholder:text-slate-400 focus:outline-none tabular-nums"
          />
        </div>

        <select
          value={periodDays}
          onChange={(e) => setPeriodDays(e.target.value)}
          aria-label="Subscription period"
          className="xl:w-36 shrink-0 h-10 px-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
        >
          {SUBSCRIPTION_PRESETS.map((p) => (
            <option key={p.days} value={String(p.days)}>
              {p.label} ({p.caption})
            </option>
          ))}
          <option value="0">No plan yet</option>
        </select>

        {periodDays !== '0' && (
          <div className="xl:w-48 shrink-0 flex items-center h-10 bg-slate-50 border border-slate-300 rounded-md focus-within:bg-white focus-within:border-emerald-900 focus-within:ring-2 focus-within:ring-emerald-900/15 overflow-hidden">
            <span className="pl-2.5 pr-2 text-xs text-slate-600 border-r border-slate-200 h-full flex items-center select-none whitespace-nowrap">
              Start
            </span>
            <input
              type="date"
              min="1970-01-01"
              max="2100-12-31"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (error) setError(null);
              }}
              title="Start date (change for existing/old customers)"
              aria-label="Subscription start date"
              className="w-full h-full px-2 text-xs text-slate-900 bg-transparent focus:outline-none tabular-nums cursor-pointer"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="sm:col-span-2 xl:col-span-1 h-10 px-4 inline-flex items-center justify-center gap-1.5 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {submitting ? 'Saving' : 'Add'}
        </button>
      </div>

      {showStartPreview && !error && (
        <p className="text-xs text-slate-500 tabular-nums">
          Starts {formatCalendarDate(startDate)} · Renews{' '}
          {formatCalendarDate(addDaysToDateString(startDate, previewDaysNum))}
        </p>
      )}

      {error && (
        <div role="alert" className="text-xs text-red-700 flex items-center gap-2">
          <span>{error}</span>
          {duplicateE164 && onHighlightDuplicate && (
            <button
              type="button"
              onClick={() => {
                onHighlightDuplicate(duplicateE164);
                setError(null);
                setDuplicateE164(null);
              }}
              className="underline font-medium hover:text-red-900"
            >
              Show existing row
            </button>
          )}
        </div>
      )}
    </form>
  );
}
