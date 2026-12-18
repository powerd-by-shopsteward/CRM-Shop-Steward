import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Mail, X } from 'lucide-react';
import type { Customer, EmailTemplate, EmailTemplateStage } from '../types/crm';
import {
  buildGmailComposeUrl,
  buildMailtoUrl,
  diffCalendarDays,
  getSubscriptionStatus,
  getTodayDateString,
  isValidEmail,
} from '../lib/format';
import { renderTemplateBody } from '../lib/defaultTemplates';

interface EmailModalProps {
  customer: Customer | null;
  templates: EmailTemplate[];
  onClose: () => void;
  onSaveEmail: (customerId: string, email: string) => Promise<void>;
  onLogEmail: (input: {
    customerId: string;
    channel: 'mail_app' | 'gmail' | 'copied';
    templateTitle: string;
    subject: string;
    messageBody: string;
  }) => Promise<void>;
  onManageTemplates: () => void;
}

function getPreferredStage(customer: Customer): EmailTemplateStage {
  const sub = getSubscriptionStatus(customer);
  if (sub.state === 'expired') return 'expired';
  if (sub.state === 'renewing_soon') return 'renewal_soon';
  if (customer.subscription_start_at) {
    const sinceStart = diffCalendarDays(customer.subscription_start_at, getTodayDateString());
    if (sinceStart >= 0 && sinceStart <= 2) return 'delivered';
  }
  return 'general';
}

export function EmailModal({
  customer,
  templates,
  onClose,
  onSaveEmail,
  onLogEmail,
  onManageTemplates,
}: EmailModalProps) {
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [emailDraft, setEmailDraft] = useState('');
  const [editingEmail, setEditingEmail] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const recommendedTemplate = useMemo(() => {
    if (!customer || templates.length === 0) return null;
    const preferred = getPreferredStage(customer);
    return (
      templates.find((t) => t.stage === preferred) ??
      templates.find((t) => t.stage === 'general') ??
      templates[0]
    );
  }, [customer, templates]);

  useEffect(() => {
    if (!customer) return;
    setEmailDraft(customer.email);
    setEditingEmail(!customer.email.trim());
    setEmailError(null);
    setCopied(false);

    if (recommendedTemplate) {
      setSelectedTemplateId(recommendedTemplate.id);
      setSubject(renderTemplateBody(recommendedTemplate.subject, customer));
      setBody(renderTemplateBody(recommendedTemplate.body, customer));
    } else {
      setSelectedTemplateId('');
      setSubject(`Update from ShopSteward`);
      setBody(`Hi ${customer.name.trim() || 'there'},\n\n`);
    }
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

  const activeEmail = (editingEmail || !customer.email.trim() ? emailDraft : customer.email).trim();
  const hasValidEmail = isValidEmail(activeEmail);
  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);
  const mailtoUrl = hasValidEmail ? buildMailtoUrl(activeEmail, subject, body) : '#';
  const gmailUrl = hasValidEmail ? buildGmailComposeUrl(activeEmail, subject, body) : '#';

  function handleSelectTemplate(id: string) {
    if (!customer) return;
    setSelectedTemplateId(id);
    if (!id) {
      setSubject('');
      setBody('');
      return;
    }
    const found = templates.find((t) => t.id === id);
    if (found) {
      setSubject(renderTemplateBody(found.subject, customer));
      setBody(renderTemplateBody(found.body, customer));
    }
  }

  async function handleSaveEmailClick() {
    if (!customer) return;
    const trimmed = emailDraft.trim();
    if (!isValidEmail(trimmed)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailError(null);
    if (trimmed === customer.email) {
      setEditingEmail(false);
      return;
    }
    setSavingEmail(true);
    try {
      await onSaveEmail(customer.id, trimmed);
      setEditingEmail(false);
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Could not save email address.');
    } finally {
      setSavingEmail(false);
    }
  }

  function handleChannelOpen(channel: 'mail_app' | 'gmail') {
    if (!customer || !hasValidEmail) return;
    if (activeEmail !== customer.email) {
      void onSaveEmail(customer.id, activeEmail).catch(() => {});
      setEditingEmail(false);
    }
    void onLogEmail({
      customerId: customer.id,
      channel,
      templateTitle: selectedTemplate?.title ?? 'Custom email',
      subject: subject.trim() || '(no subject)',
      messageBody: body.trim() || '(opened blank email)',
    });
  }

  async function handleCopy() {
    if (!customer || (!subject.trim() && !body.trim())) return;
    const combined = subject.trim() ? `Subject: ${subject.trim()}\n\n${body.trim()}` : body.trim();
    try {
      await navigator.clipboard.writeText(combined);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      await onLogEmail({
        customerId: customer.id,
        channel: 'copied',
        templateTitle: selectedTemplate?.title ?? 'Custom email',
        subject: subject.trim() || '(no subject)',
        messageBody: body.trim() || subject.trim(),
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
      aria-label="Send email to customer"
    >
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-md overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Send email</h2>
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
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Recipient email */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="email-recipient" className="text-xs font-medium text-slate-700">
                To
              </label>
              {!editingEmail && customer.email && (
                <button
                  type="button"
                  onClick={() => {
                    setEmailDraft(customer.email);
                    setEditingEmail(true);
                    setEmailError(null);
                  }}
                  className="text-xs text-emerald-900 hover:underline"
                >
                  Change email
                </button>
              )}
            </div>

            {editingEmail || !customer.email.trim() ? (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <input
                    id="email-recipient"
                    type="email"
                    maxLength={254}
                    autoFocus={!customer.email.trim()}
                    value={emailDraft}
                    onChange={(e) => {
                      setEmailDraft(e.target.value);
                      if (emailError) setEmailError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveEmailClick();
                      }
                    }}
                    placeholder="customer@example.com"
                    className="flex-1 h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900"
                  />
                  <button
                    type="button"
                    disabled={savingEmail || !emailDraft.trim()}
                    onClick={() => void handleSaveEmailClick()}
                    className="h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md whitespace-nowrap"
                  >
                    {savingEmail ? 'Saving' : 'Save'}
                  </button>
                </div>
                {emailError && <p className="text-xs text-red-700">{emailError}</p>}
              </div>
            ) : (
              <div className="text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md px-3 py-2 truncate">
                {customer.email}
              </div>
            )}
          </div>

          {/* Template picker */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="email-template-select" className="text-xs font-medium text-slate-700">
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
              id="email-template-select"
              value={selectedTemplateId}
              onChange={(e) => handleSelectTemplate(e.target.value)}
              className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
              <option value="">Blank email</option>
            </select>
          </div>

          {/* Subject */}
          <div className="space-y-1.5">
            <label htmlFor="email-subject" className="text-xs font-medium text-slate-700">
              Subject
            </label>
            <input
              id="email-subject"
              type="text"
              maxLength={200}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Email subject..."
              className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-900"
            />
          </div>

          {/* Body */}
          <div className="space-y-1.5">
            <label htmlFor="email-body" className="text-xs font-medium text-slate-700">
              Message
            </label>
            <textarea
              id="email-body"
              rows={6}
              maxLength={4000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your email..."
              className="w-full p-3 text-sm leading-6 text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900 focus:ring-2 focus:ring-emerald-900/15 resize-y"
            />
          </div>

          <p className="text-xs text-slate-500">
            Opens Gmail in a new tab or your default mail app with the subject and message ready.
            Press Send there to deliver.
          </p>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!subject.trim() && !body.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? 'Copied' : 'Copy'}
          </button>

          {hasValidEmail ? (
            <>
              <a
                href={mailtoUrl}
                onClick={() => handleChannelOpen('mail_app')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                Open Mail app
              </a>

              <a
                href={gmailUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => handleChannelOpen('gmail')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap"
              >
                Open in Gmail
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setEmailError('Add a valid email address above first.')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-900/50 rounded-md cursor-not-allowed whitespace-nowrap"
            >
              Open in Gmail
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
