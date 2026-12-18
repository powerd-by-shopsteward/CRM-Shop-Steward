import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { SUBSCRIPTION_PRESETS, type Customer } from '../types/crm';
import {
  addDaysToDateString,
  formatCalendarDate,
  formatINR,
  getTodayDateString,
  isValidCalendarDate,
  parseAdvanceAmount,
  parseSubscriptionDays,
} from '../lib/format';

interface DeliverModalProps {
  customer: Customer | null;
  mode: 'deliver' | 'renew' | 'start';
  onClose: () => void;
  onConfirm: (price: number, days: number, startDate: string) => Promise<void>;
}

const PRESET_DAY_VALUES = new Set(SUBSCRIPTION_PRESETS.map((p) => p.days));

export function DeliverModal({ customer, mode, onClose, onConfirm }: DeliverModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [priceInput, setPriceInput] = useState('');
  const [validatedPrice, setValidatedPrice] = useState<number>(0);
  const [selectedPreset, setSelectedPreset] = useState<number | 'custom'>(30);
  const [customDays, setCustomDays] = useState('');
  const [startDate, setStartDate] = useState<string>(() => getTodayDateString());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!customer) return;
    setStep(1);
    setPriceInput(customer.subscription_price > 0 ? String(customer.subscription_price) : '');
    setValidatedPrice(customer.subscription_price > 0 ? customer.subscription_price : 0);

    if (customer.subscription_days > 0) {
      if (PRESET_DAY_VALUES.has(customer.subscription_days)) {
        setSelectedPreset(customer.subscription_days);
        setCustomDays('');
      } else {
        setSelectedPreset('custom');
        setCustomDays(String(customer.subscription_days));
      }
    } else {
      setSelectedPreset(30);
      setCustomDays('');
    }

    const currentToday = getTodayDateString();
    const shouldExtend =
      mode === 'renew' &&
      Boolean(customer.subscription_renews_at) &&
      (customer.subscription_renews_at as string) > currentToday;
    setStartDate(shouldExtend ? (customer.subscription_renews_at as string) : currentToday);

    setError(null);
    setSubmitting(false);
  }, [customer, mode]);

  useEffect(() => {
    if (!customer) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [customer, submitting, onClose]);

  if (!customer) return null;

  const today = getTodayDateString();
  const extendsFutureRenewal =
    mode === 'renew' &&
    Boolean(customer.subscription_renews_at) &&
    (customer.subscription_renews_at as string) > today;
  const validStartDate = isValidCalendarDate(startDate);

  const resolvedDays =
    selectedPreset === 'custom' ? parseSubscriptionDays(customDays) : { valid: true, value: selectedPreset };
  const previewRenewalDate =
    resolvedDays.valid && validStartDate
      ? addDaysToDateString(startDate, resolvedDays.value)
      : null;

  const title =
    mode === 'deliver'
      ? 'Deliver & start subscription'
      : mode === 'renew'
        ? 'Renew subscription'
        : 'Start subscription';

  function handleStepOneSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = parseAdvanceAmount(priceInput);
    if (!parsed.valid || parsed.value <= 0) {
      setError('Enter a subscription price greater than ₹0.');
      return;
    }
    setValidatedPrice(parsed.value);
    setStep(2);
  }

  async function handleStepTwoSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!resolvedDays.valid) {
      setError('Enter a valid number of days (1 to 3,650).');
      return;
    }
    if (!isValidCalendarDate(startDate)) {
      setError('Enter a valid start date.');
      return;
    }
    setSubmitting(true);
    try {
      await onConfirm(validatedPrice, resolvedDays.value, startDate);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save subscription.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-slate-900/40"
        onClick={() => {
          if (!submitting) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md max-h-[92vh] overflow-y-auto bg-white border border-slate-200 rounded-md">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                Step {step} of 2
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-700 tabular-nums">
                {customer.phone_display}
              </span>
              {customer.name ? ` · ${customer.name}` : ''}
              {customer.category ? ` · ${customer.category}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!submitting) onClose();
            }}
            aria-label="Close dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === 1 ? (
          <form onSubmit={handleStepOneSubmit}>
            <div className="p-5 space-y-4">
              {mode === 'deliver' && customer.advance_amount > 0 && (
                <div className="text-xs text-emerald-950 bg-[#0F5132]/[0.06] border border-emerald-900/15 rounded-md px-3 py-2 flex items-center justify-between">
                  <span>Advance paid for software</span>
                  <span className="font-semibold tabular-nums">
                    {formatINR(customer.advance_amount)}
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="deliver-subscription-price"
                  className="block text-xs font-medium text-slate-700"
                >
                  Subscription price (INR)
                </label>
                <div className="flex items-center h-11 bg-slate-50 border border-slate-300 rounded-md focus-within:bg-white focus-within:border-emerald-900 focus-within:ring-2 focus-within:ring-emerald-900/15 overflow-hidden">
                  <span className="pl-3.5 pr-2 text-sm font-medium text-slate-600 select-none">
                    ₹
                  </span>
                  <input
                    id="deliver-subscription-price"
                    type="text"
                    inputMode="decimal"
                    autoFocus
                    value={priceInput}
                    onChange={(e) => {
                      setPriceInput(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="e.g. 999"
                    className="w-full h-full pr-3 text-base font-medium text-slate-900 bg-transparent placeholder:text-slate-400 placeholder:font-normal focus:outline-none tabular-nums"
                  />
                </div>
                <p className="text-xs text-slate-500">
                  {mode === 'deliver'
                    ? 'Enter the recurring subscription amount. Next, pick the subscription period.'
                    : 'Confirm or update the subscription price for this cycle.'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="px-3 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md"
                >
                  {error}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors"
              >
                OK
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleStepTwoSubmit}>
            <div className="p-5 space-y-4">
              <div className="text-xs text-emerald-950 bg-[#0F5132]/[0.06] border border-emerald-900/15 rounded-md px-3 py-2 flex items-center justify-between">
                <span>Subscription price</span>
                <span className="font-semibold tabular-nums">{formatINR(validatedPrice)}</span>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700">
                  Subscription period
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {SUBSCRIPTION_PRESETS.map((preset) => {
                    const active = selectedPreset === preset.days;
                    return (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={() => {
                          setSelectedPreset(preset.days);
                          setError(null);
                        }}
                        className={`px-3 py-2.5 text-left border rounded-md transition-colors ${
                          active
                            ? 'border-emerald-900 bg-[#0F5132]/[0.09] text-[#0B2E22]'
                            : 'border-slate-200 bg-white text-slate-800 hover:border-emerald-900/40'
                        }`}
                      >
                        <div className="text-sm font-semibold tabular-nums">{preset.label}</div>
                        <div className="text-xs text-slate-500">{preset.caption}</div>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedPreset('custom');
                    setError(null);
                  }}
                  className={`w-full px-3 py-2 text-left text-xs font-medium border rounded-md transition-colors ${
                    selectedPreset === 'custom'
                      ? 'border-emerald-900 bg-[#0F5132]/[0.09] text-[#0B2E22]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-900/40'
                  }`}
                >
                  Custom days
                </button>

                {selectedPreset === 'custom' && (
                  <div className="flex items-center h-10 bg-slate-50 border border-slate-300 rounded-md focus-within:bg-white focus-within:border-emerald-900 focus-within:ring-2 focus-within:ring-emerald-900/15 overflow-hidden">
                    <input
                      type="text"
                      inputMode="numeric"
                      autoFocus
                      value={customDays}
                      onChange={(e) => {
                        setCustomDays(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="e.g. 45"
                      aria-label="Custom subscription days"
                      className="w-full h-full px-3 text-sm text-slate-900 bg-transparent placeholder:text-slate-400 focus:outline-none tabular-nums"
                    />
                    <span className="pr-3 text-xs text-slate-500 select-none">days</span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="deliver-start-date"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Start date
                  </label>
                  {startDate !== today && (
                    <button
                      type="button"
                      onClick={() => {
                        setStartDate(today);
                        if (error) setError(null);
                      }}
                      className="text-xs text-emerald-900 hover:underline"
                    >
                      Set to today
                    </button>
                  )}
                </div>
                <input
                  id="deliver-start-date"
                  type="date"
                  min="1970-01-01"
                  max="2100-12-31"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (error) setError(null);
                  }}
                  className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/15 tabular-nums"
                />
                <p className="text-xs text-slate-500">
                  {extendsFutureRenewal && startDate === customer.subscription_renews_at
                    ? 'Extends from the current renewal date so no remaining paid days are lost.'
                    : 'Pick an earlier date if this is an existing customer.'}
                </p>
              </div>

              {previewRenewalDate && (
                <div className="border-t border-slate-200 pt-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between text-slate-700 tabular-nums">
                    <span>Starts {formatCalendarDate(startDate)}</span>
                    <span className="font-semibold text-emerald-950">
                      Renews {formatCalendarDate(previewRenewalDate)}
                    </span>
                  </div>
                  {mode === 'deliver' && (
                    <p className="text-slate-500">
                      This moves the contact from All leads to Customers and starts the countdown.
                    </p>
                  )}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="px-3 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md"
                >
                  {error}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setStep(1);
                  setError(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 disabled:opacity-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-md transition-colors"
              >
                {submitting ? 'Saving...' : 'OK'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
