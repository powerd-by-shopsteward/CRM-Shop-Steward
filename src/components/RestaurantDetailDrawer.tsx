import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Mail, RefreshCw, X } from 'lucide-react';
import {
  FREE_INVOICE_LIMIT,
  RESTAURANT_CRM_STAGES,
  formatRelativeTime,
  formatTimestamp,
  getNormalizedPlan,
  getPlanDisplayLabel,
  getRestaurantExpiryInfo,
  updateRestaurantCrm,
  type RestaurantCrmStage,
  type ShopStewardRestaurant,
} from '../lib/restaurantRepository';

interface RestaurantDetailDrawerProps {
  restaurant: ShopStewardRestaurant | null;
  onClose: () => void;
  onSaved: (updated: ShopStewardRestaurant) => void;
  onOpenEmail: (restaurant: ShopStewardRestaurant) => void;
  onToast: (message: string) => void;
}

export function RestaurantDetailDrawer({
  restaurant,
  onClose,
  onSaved,
  onOpenEmail,
  onToast,
}: RestaurantDetailDrawerProps) {
  const [crmStage, setCrmStage] = useState<RestaurantCrmStage>('NEW');
  const [followUpDate, setFollowUpDate] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'email' | 'user_id' | null>(null);

  useEffect(() => {
    if (!restaurant) return;
    setCrmStage(restaurant.crm_stage);
    setFollowUpDate(restaurant.follow_up_date ?? '');
    setAssignedTo(restaurant.assigned_to);
    setNotes(restaurant.notes);
    setError(null);
    setSaving(false);
    setCopiedField(null);
  }, [restaurant]);

  useEffect(() => {
    if (!restaurant) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [restaurant, saving, onClose]);

  if (!restaurant) return null;

  const plan = getNormalizedPlan(restaurant);
  const planLabel = getPlanDisplayLabel(restaurant);
  const expiry = getRestaurantExpiryInfo(restaurant);
  const freePct = Math.min(100, Math.round((restaurant.free_invoices_used / FREE_INVOICE_LIMIT) * 100));

  const isDirty =
    crmStage !== restaurant.crm_stage ||
    (followUpDate || null) !== (restaurant.follow_up_date || null) ||
    assignedTo !== restaurant.assigned_to ||
    notes !== restaurant.notes;

  const planToneClass =
    expiry.tone === 'emerald'
      ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
      : expiry.tone === 'amber'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : expiry.tone === 'red'
          ? 'bg-red-50 text-red-700 border-red-200'
          : 'bg-slate-100 text-slate-700 border-slate-200';

  async function handleCopy(field: 'email' | 'user_id', value: string | null) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      onToast(field === 'email' ? 'Email copied' : 'User ID copied');
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 1500);
    } catch {
      onToast('Clipboard unavailable');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!restaurant) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateRestaurantCrm(restaurant.user_id, {
        crm_stage: crmStage,
        follow_up_date: followUpDate || null,
        assigned_to: assignedTo,
        notes,
      });
      onSaved(updated);
      onToast('Restaurant CRM details saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Restaurant details"
    >
      <div
        className="fixed inset-0 bg-slate-900/35"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                {restaurant.restaurant_name ?? 'Unnamed restaurant'}
              </h2>
              <span
                className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded tabular-nums whitespace-nowrap ${planToneClass}`}
              >
                {planLabel}
              </span>
            </div>

            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{restaurant.owner_name ?? '—'}</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="truncate">{restaurant.email ?? '—'}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => onOpenEmail(restaurant)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded transition-colors"
              >
                <Mail className="w-3 h-3" />
                Mail
              </button>
              <button
                type="button"
                disabled={!restaurant.email}
                onClick={() => void handleCopy('email', restaurant.email)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:border-emerald-900/40 hover:text-emerald-900 disabled:opacity-40 rounded transition-colors"
              >
                {copiedField === 'email' ? (
                  <Check className="w-3 h-3 text-emerald-700" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                Copy email
              </button>
              <button
                type="button"
                onClick={() => void handleCopy('user_id', restaurant.user_id)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:border-emerald-900/40 hover:text-emerald-900 rounded transition-colors"
              >
                {copiedField === 'user_id' ? (
                  <Check className="w-3 h-3 text-emerald-700" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                Copy User ID
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!saving) onClose();
            }}
            aria-label="Close panel"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Read-only Auto-Synced Profile & Billing */}
          <section className="bg-[#0F5132]/[0.04] border border-emerald-900/15 rounded-md p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-emerald-900/10">
              <h3 className="text-xs font-semibold text-[#0B2E22]">
                Auto-Synced Profile &amp; Billing
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-emerald-900 bg-white border border-emerald-900/20 rounded whitespace-nowrap">
                <RefreshCw className="w-2.5 h-2.5" />
                Synced automatically
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-[11px] text-slate-500">Owner</dt>
                <dd className="mt-0.5 text-slate-900 font-medium break-words">
                  {restaurant.owner_name ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Email</dt>
                <dd className="mt-0.5 text-slate-900 break-all">
                  {restaurant.email ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">GST Number</dt>
                <dd className="mt-0.5 text-slate-900 tabular-nums break-all">
                  {restaurant.gst_number ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">GST %</dt>
                <dd className="mt-0.5 text-slate-900 tabular-nums">
                  {restaurant.gst_percent !== null ? `${restaurant.gst_percent}%` : '—'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] text-slate-500">UPI ID</dt>
                <dd className="mt-0.5 text-slate-900 break-all">
                  {restaurant.upi_id ?? '—'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] text-slate-500">Address</dt>
                <dd className="mt-0.5 text-slate-900 leading-5 break-words">
                  {restaurant.address ?? '—'}
                </dd>
              </div>
            </dl>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs pt-3 border-t border-emerald-900/10">
              <div>
                <dt className="text-[11px] text-slate-500">Plan</dt>
                <dd className="mt-0.5 text-slate-900 font-semibold tabular-nums">{planLabel}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Status</dt>
                <dd
                  className={`mt-0.5 font-medium ${
                    expiry.tone === 'red'
                      ? 'text-red-700'
                      : expiry.tone === 'amber'
                        ? 'text-amber-800'
                        : expiry.tone === 'emerald'
                          ? 'text-emerald-900'
                          : 'text-slate-700'
                  }`}
                >
                  {restaurant.subscription_status ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Started At</dt>
                <dd className="mt-0.5 text-slate-800 tabular-nums">
                  {formatTimestamp(restaurant.subscription_started_at)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Expires At</dt>
                <dd className="mt-0.5 text-slate-800 tabular-nums">
                  {formatTimestamp(restaurant.subscription_expires_at)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Days Left</dt>
                <dd
                  className={`mt-0.5 font-semibold tabular-nums ${
                    expiry.isExpired
                      ? 'text-red-700'
                      : expiry.isExpiringSoon
                        ? 'text-amber-800'
                        : expiry.isActivePaid
                          ? 'text-emerald-900'
                          : 'text-slate-500'
                  }`}
                >
                  {expiry.isPaid
                    ? expiry.daysLeft !== null
                      ? expiry.isExpired
                        ? expiry.statusLabel
                        : `${expiry.daysLeft} ${expiry.daysLeft === 1 ? 'day' : 'days'} left`
                      : '—'
                    : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Total Invoices</dt>
                <dd className="mt-0.5 text-slate-900 font-semibold tabular-nums">
                  {restaurant.total_invoices.toLocaleString('en-IN')}
                </dd>
              </div>
              <div className="col-span-2">
                <div className="flex items-center justify-between text-[11px]">
                  <dt className="text-slate-500">Free Invoices Used</dt>
                  <dd className="font-medium text-slate-800 tabular-nums">
                    {restaurant.free_invoices_used} / {FREE_INVOICE_LIMIT}
                  </dd>
                </div>
                <div className="mt-1.5 h-1.5 w-full bg-emerald-900/10 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      restaurant.free_invoices_used >= 25
                        ? 'bg-amber-600'
                        : plan === 'FREE'
                          ? 'bg-emerald-800'
                          : 'bg-slate-400'
                    }`}
                    style={{ width: `${freePct}%` }}
                  />
                </div>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Signed Up At</dt>
                <dd className="mt-0.5 text-slate-800 tabular-nums">
                  {formatTimestamp(restaurant.signed_up_at)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Last Synced At</dt>
                <dd className="mt-0.5 text-slate-800 tabular-nums">
                  {formatTimestamp(restaurant.last_synced_at)}
                  {restaurant.last_synced_at && (
                    <span className="block text-[11px] text-slate-500">
                      {formatRelativeTime(restaurant.last_synced_at)}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          {/* Editable CRM Management form */}
          <section className="border-t border-slate-200 pt-5">
            <div className="mb-3.5">
              <h3 className="text-xs font-semibold text-slate-900">CRM Management</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Changes here update only your manual follow-up fields and never overwrite synced billing data.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="px-3 py-2.5 text-xs leading-5 text-red-800 bg-red-50 border border-red-200 rounded-md"
                >
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="restaurant-crm-stage"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    CRM Stage
                  </label>
                  <select
                    id="restaurant-crm-stage"
                    value={crmStage}
                    onChange={(e) => setCrmStage(e.target.value as RestaurantCrmStage)}
                    className="w-full h-9 px-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
                  >
                    {RESTAURANT_CRM_STAGES.map((stage) => (
                      <option key={stage.value} value={stage.value}>
                        {stage.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="restaurant-follow-up-date"
                      className="text-xs font-medium text-slate-700"
                    >
                      Follow-up Date
                    </label>
                    {followUpDate && (
                      <button
                        type="button"
                        onClick={() => setFollowUpDate('')}
                        className="text-[11px] text-slate-500 hover:text-slate-900 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    id="restaurant-follow-up-date"
                    type="date"
                    min="1970-01-01"
                    max="2100-12-31"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="restaurant-assigned-to"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Assigned To
                </label>
                <input
                  id="restaurant-assigned-to"
                  type="text"
                  maxLength={120}
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="Enter owner or team member name"
                  className="w-full h-9 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900"
                />
              </div>

              <div>
                <label
                  htmlFor="restaurant-crm-notes"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Notes
                </label>
                <textarea
                  id="restaurant-crm-notes"
                  rows={4}
                  maxLength={8000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Call notes, onboarding updates, renewal reminders..."
                  className="w-full p-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900 resize-y"
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-500">
                  {isDirty ? 'Unsaved changes' : 'All changes saved'}
                </span>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
