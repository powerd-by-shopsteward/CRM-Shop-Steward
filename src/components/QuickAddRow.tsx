import { useState, type FormEvent, type RefObject } from 'react';
import { Plus } from 'lucide-react';
import {
  CUSTOMER_STATUSES,
  type CreateCustomerInput,
  type CustomerStatus,
} from '../types/crm';
import { normalizeIndianPhone, parseAdvanceAmount } from '../lib/format';
import { CrmError } from '../lib/crmRepository';

interface QuickAddRowProps {
  phoneInputRef: RefObject<HTMLInputElement | null>;
  categorySuggestionsId: string;
  onAdd: (input: CreateCustomerInput) => Promise<void>;
  onHighlightDuplicate?: (phoneE164: string) => void;
}

export function QuickAddRow({
  phoneInputRef,
  categorySuggestionsId,
  onAdd,
  onHighlightDuplicate,
}: QuickAddRowProps) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState<CustomerStatus>('new');
  const [advance, setAdvance] = useState('');
  const [note, setNote] = useState('');
  const [markCalled, setMarkCalled] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateE164, setDuplicateE164] = useState<string | null>(null);

  const showAdvance = status === 'advance' || status === 'confirmed';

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

    const parsedAdvance = showAdvance ? parseAdvanceAmount(advance) : { valid: true, value: 0 };
    if (!parsedAdvance.valid) {
      setError('Enter a valid advance amount in INR.');
      return;
    }

    setSubmitting(true);
    try {
      await onAdd({
        phone_e164: normalized.e164,
        phone_display: normalized.display,
        name: name.trim(),
        category: category.trim(),
        status,
        advance_amount: parsedAdvance.value,
        initial_note: note.trim() || undefined,
        last_call_at: markCalled ? new Date().toISOString() : null,
      });

      setPhone('');
      setName('');
      setCategory('');
      setStatus('new');
      setAdvance('');
      setNote('');
      setMarkCalled(false);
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
      aria-label="Add customer"
    >
      <div className="flex flex-col sm:grid sm:grid-cols-2 xl:flex xl:flex-row xl:flex-wrap gap-2.5 items-stretch xl:items-center">
        <div className="xl:w-48 shrink-0 flex items-center h-10 bg-slate-50 border border-slate-300 rounded-md focus-within:bg-white focus-within:border-emerald-900 focus-within:ring-2 focus-within:ring-emerald-900/15 overflow-hidden">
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
          maxLength={80}
          list={categorySuggestionsId}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Category (type any)"
          aria-label="Category"
          className="xl:flex-1 xl:min-w-[140px] h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/15"
        />

        <input
          type="text"
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (optional)"
          aria-label="Customer name"
          className="xl:flex-1 xl:min-w-[130px] h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/15"
        />

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as CustomerStatus)}
          aria-label="Initial status"
          className="xl:w-40 shrink-0 h-10 px-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/15"
        >
          {CUSTOMER_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        {showAdvance && (
          <div className="xl:w-28 shrink-0 flex items-center h-10 bg-slate-50 border border-slate-300 rounded-md focus-within:bg-white focus-within:border-emerald-900 focus-within:ring-2 focus-within:ring-emerald-900/15 overflow-hidden">
            <span className="pl-2.5 pr-1 text-xs font-medium text-slate-600 select-none">₹</span>
            <input
              type="text"
              inputMode="decimal"
              value={advance}
              onChange={(e) => setAdvance(e.target.value)}
              placeholder="0"
              aria-label="Advance amount in INR"
              className="w-full h-full pr-2 text-sm text-slate-900 bg-transparent placeholder:text-slate-400 focus:outline-none tabular-nums"
            />
          </div>
        )}

        <input
          type="text"
          maxLength={4000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="First note (optional)"
          aria-label="Initial note"
          className="sm:col-span-2 xl:flex-[1.3] xl:min-w-[160px] h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/15"
        />

        <button
          type="submit"
          disabled={submitting}
          className="sm:col-span-2 xl:col-span-1 h-10 px-4 inline-flex items-center justify-center gap-1.5 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
        >
          <Plus className="w-4 h-4" />
          {submitting ? 'Saving' : 'Add'}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={markCalled}
            onChange={(e) => setMarkCalled(e.target.checked)}
            className="w-3.5 h-3.5 rounded border-slate-300 accent-emerald-900"
          />
          <span>Stamp last call now (auto-schedules next call)</span>
        </label>

        {error && (
          <div role="alert" className="text-red-700 flex items-center gap-2">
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
      </div>
    </form>
  );
}
