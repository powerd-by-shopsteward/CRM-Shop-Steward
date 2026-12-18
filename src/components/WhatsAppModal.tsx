import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, X } from 'lucide-react';
import type { Customer, WhatsAppTemplate } from '../types/crm';
import { buildWhatsAppUrl } from '../lib/format';
import { renderTemplateBody } from '../lib/defaultTemplates';

interface WhatsAppModalProps {
  customer: Customer | null;
  templates: WhatsAppTemplate[];
  onClose: () => void;
  onLogOutreach: (input: {
    customerId: string;
    status: 'opened' | 'copied';
    templateTitle: string;
    messageBody: string;
  }) => Promise<void>;
  onManageTemplates: () => void;
}

export function WhatsAppModal({
  customer,
  templates,
  onClose,
  onLogOutreach,
  onManageTemplates,
}: WhatsAppModalProps) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  const recommendedTemplate = useMemo(() => {
    if (!customer || templates.length === 0) return null;
    if (customer.status === 'confirmed') {
      const renewalMatch = templates.find(
        (t) => t.stage === 'confirmed' && t.title.toLowerCase().includes('renew'),
      );
      if (renewalMatch) return renewalMatch;
    }
    return (
      templates.find((t) => t.stage === customer.status) ??
      templates.find((t) => t.stage === 'general') ??
      templates[0]
    );
  }, [customer, templates]);

  useEffect(() => {
    if (!customer) return;
    if (recommendedTemplate) {
      setSelectedTemplateId(recommendedTemplate.id);
      setMessage(renderTemplateBody(recommendedTemplate.body, customer));
    } else {
      setSelectedTemplateId('');
      setMessage(
        `Hi ${customer.name.trim() || 'there'}, following up from ShopSteward${
          customer.category.trim() ? ` regarding ${customer.category.trim()}` : ''
        }.`,
      );
    }
    setCopied(false);
  }, [customer?.id, recommendedTemplate]);

  useEffect(() => {
    if (!customer) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [customer, onClose]);

  if (!customer) return null;

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);
  const waUrl = buildWhatsAppUrl(customer.phone_e164, message);

  function handleSelectTemplate(id: string) {
    if (!customer) return;
    setSelectedTemplateId(id);
    if (!id) {
      setMessage('');
      return;
    }
    const found = templates.find((t) => t.id === id);
    if (found) {
      setMessage(renderTemplateBody(found.body, customer));
    }
  }

  function handleOpenClick() {
    if (!customer) return;
    void onLogOutreach({
      customerId: customer.id,
      status: 'opened',
      templateTitle: selectedTemplate?.title ?? 'Custom message',
      messageBody: message.trim() || '(opened blank chat)',
    });
  }

  async function handleCopy() {
    if (!customer || !message.trim()) return;
    try {
      await navigator.clipboard.writeText(message.trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      await onLogOutreach({
        customerId: customer.id,
        status: 'copied',
        templateTitle: selectedTemplate?.title ?? 'Custom message',
        messageBody: message.trim(),
      });
    } catch {
      // Clipboard unavailable.
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Send WhatsApp message"
    >
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">WhatsApp message</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              <span className="font-medium text-slate-700 tabular-nums">{customer.phone_display}</span>
              {customer.name ? ` · ${customer.name}` : ''}
              {customer.category ? ` · ${customer.category}` : ''}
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

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="wa-template-select" className="text-xs font-medium text-slate-700">
                Template
              </label>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onManageTemplates();
                }}
                className="text-xs text-emerald-900 hover:underline"
              >
                Edit templates
              </button>
            </div>
            <select
              id="wa-template-select"
              value={selectedTemplateId}
              onChange={(e) => handleSelectTemplate(e.target.value)}
              className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
              <option value="">Blank message</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="wa-message-body" className="text-xs font-medium text-slate-700">
              Message preview
            </label>
            <textarea
              id="wa-message-body"
              rows={5}
              maxLength={4000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your WhatsApp message..."
              className="w-full p-3 text-sm leading-6 text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/15 resize-y"
            />
          </div>

          <p className="text-xs text-slate-500">
            Opens in your WhatsApp Business app or WhatsApp Web with this text filled in. Press Send
            there to deliver.
          </p>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!message.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied & logged' : 'Copy text'}
          </button>

          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleOpenClick}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap"
          >
            Open in WhatsApp
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
