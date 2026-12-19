import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Mail, X } from 'lucide-react';
import { buildGmailComposeUrl, buildMailtoUrl, isValidEmail } from '../lib/format';
import {
  FREE_INVOICE_LIMIT,
  RESTAURANT_EMAIL_TEMPLATES,
  getPlanDisplayLabel,
  getRecommendedRestaurantTemplate,
  getRestaurantExpiryInfo,
  renderRestaurantTemplate,
  type RestaurantEmailTemplateId,
  type ShopStewardRestaurant,
} from '../lib/restaurantRepository';

interface RestaurantEmailModalProps {
  restaurant: ShopStewardRestaurant | null;
  onClose: () => void;
  onToast: (message: string) => void;
}

export function RestaurantEmailModal({
  restaurant,
  onClose,
  onToast,
}: RestaurantEmailModalProps) {
  const [selectedId, setSelectedId] = useState<RestaurantEmailTemplateId>('general');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [copied, setCopied] = useState(false);

  const recommended = useMemo(
    () => (restaurant ? getRecommendedRestaurantTemplate(restaurant) : null),
    [restaurant],
  );

  useEffect(() => {
    if (!restaurant || !recommended) return;
    setSelectedId(recommended.id);
    setSubject(renderRestaurantTemplate(recommended.subject, restaurant));
    setBody(renderRestaurantTemplate(recommended.body, restaurant));
    setCopied(false);
  }, [restaurant?.user_id, recommended]);

  useEffect(() => {
    if (!restaurant) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [restaurant, onClose]);

  if (!restaurant) return null;

  const recipient = (restaurant.email ?? '').trim();
  const hasValidEmail = isValidEmail(recipient);
  const expiry = getRestaurantExpiryInfo(restaurant);
  const gmailUrl = hasValidEmail ? buildGmailComposeUrl(recipient, subject, body) : '#';
  const mailtoUrl = hasValidEmail ? buildMailtoUrl(recipient, subject, body) : '#';

  function handleSelectTemplate(id: RestaurantEmailTemplateId) {
    if (!restaurant) return;
    setSelectedId(id);
    const tpl = RESTAURANT_EMAIL_TEMPLATES.find((t) => t.id === id);
    if (tpl) {
      setSubject(renderRestaurantTemplate(tpl.subject, restaurant));
      setBody(renderRestaurantTemplate(tpl.body, restaurant));
    }
  }

  async function handleCopy() {
    if (!subject.trim() && !body.trim()) return;
    const combined = subject.trim() ? `Subject: ${subject.trim()}\n\n${body.trim()}` : body.trim();
    try {
      await navigator.clipboard.writeText(combined);
      setCopied(true);
      onToast('Email text copied');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('Clipboard unavailable');
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Send email to restaurant"
    >
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-md overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Email restaurant</h2>
            <p className="mt-0.5 text-xs text-slate-500 truncate tabular-nums">
              <span className="font-medium text-slate-700">
                {restaurant.restaurant_name ?? 'Unnamed restaurant'}
              </span>
              {` · ${getPlanDisplayLabel(restaurant)}`}
              {expiry.isPaid
                ? ` · ${expiry.statusLabel}`
                : ` · ${restaurant.free_invoices_used}/${FREE_INVOICE_LIMIT} free`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="space-y-1">
            <span className="block text-xs font-medium text-slate-700">To</span>
            <div
              className={`h-9 px-3 flex items-center text-sm rounded-md border ${
                hasValidEmail
                  ? 'bg-slate-50 border-slate-200 text-slate-900'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span className="truncate">
                {recipient || 'No synced email address on this account'}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="restaurant-email-template"
              className="block text-xs font-medium text-slate-700"
            >
              Template
            </label>
            <select
              id="restaurant-email-template"
              value={selectedId}
              onChange={(e) => handleSelectTemplate(e.target.value as RestaurantEmailTemplateId)}
              className="w-full h-9 px-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
            >
              {RESTAURANT_EMAIL_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.title}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="restaurant-email-subject"
              className="block text-xs font-medium text-slate-700"
            >
              Subject
            </label>
            <input
              id="restaurant-email-subject"
              type="text"
              maxLength={240}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full h-9 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="restaurant-email-body"
              className="block text-xs font-medium text-slate-700"
            >
              Message
            </label>
            <textarea
              id="restaurant-email-body"
              rows={7}
              maxLength={5000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full p-3 text-sm leading-6 text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900 resize-y"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy text'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {hasValidEmail ? (
              <>
                <a
                  href={mailtoUrl}
                  onClick={() => onToast('Opening Mail app')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:border-emerald-900 hover:text-emerald-900 rounded-md transition-colors whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Mail app
                </a>
                <a
                  href={gmailUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onToast('Opened in Gmail')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap"
                >
                  Open in Gmail
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </>
            ) : (
              <span className="text-xs text-slate-500">Valid email required to send</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
