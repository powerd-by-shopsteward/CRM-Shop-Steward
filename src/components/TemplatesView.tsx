import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  EMAIL_TEMPLATE_STAGES,
  TEMPLATE_STAGES,
  type EmailTemplate,
  type EmailTemplateStage,
  type TemplateStage,
  type WhatsAppTemplate,
} from '../types/crm';

interface TemplatesViewProps {
  initialTab?: 'whatsapp' | 'email';
  templates: WhatsAppTemplate[];
  emailTemplates: EmailTemplate[];
  onCreate: (input: { title: string; stage: TemplateStage; body: string }) => Promise<void>;
  onUpdate: (
    id: string,
    patch: { title: string; stage: TemplateStage; body: string },
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onCreateEmail: (input: {
    title: string;
    stage: EmailTemplateStage;
    subject: string;
    body: string;
  }) => Promise<void>;
  onUpdateEmail: (
    id: string,
    patch: { title: string; stage: EmailTemplateStage; subject: string; body: string },
  ) => Promise<void>;
  onDeleteEmail: (id: string) => Promise<void>;
}

export function TemplatesView({
  initialTab = 'whatsapp',
  templates,
  emailTemplates,
  onCreate,
  onUpdate,
  onDelete,
  onCreateEmail,
  onUpdateEmail,
  onDeleteEmail,
}: TemplatesViewProps) {
  const [activeTab, setActiveTab] = useState<'whatsapp' | 'email'>(initialTab);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [waStage, setWaStage] = useState<TemplateStage>('general');
  const [emailStage, setEmailStage] = useState<EmailTemplateStage>('general');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
    resetForm();
  }, [initialTab]);

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setWaStage('general');
    setEmailStage('general');
    setSubject('');
    setBody('');
    setError(null);
    setConfirmDeleteId(null);
  }

  function switchTab(next: 'whatsapp' | 'email') {
    if (next === activeTab) return;
    setActiveTab(next);
    resetForm();
  }

  function startEditWhatsApp(t: WhatsAppTemplate) {
    setEditingId(t.id);
    setTitle(t.title);
    setWaStage(t.stage);
    setBody(t.body);
    setError(null);
  }

  function startEditEmail(t: EmailTemplate) {
    setEditingId(t.id);
    setTitle(t.title);
    setEmailStage(t.stage);
    setSubject(t.subject);
    setBody(t.body);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    const trimmedSubject = subject.trim();

    if (activeTab === 'whatsapp') {
      if (!trimmedTitle || !trimmedBody) {
        setError('Enter both a template name and a message.');
        return;
      }
    } else if (!trimmedTitle || !trimmedSubject || !trimmedBody) {
      setError('Enter a template name, subject, and message.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (activeTab === 'whatsapp') {
        if (editingId) {
          await onUpdate(editingId, { title: trimmedTitle, stage: waStage, body: trimmedBody });
        } else {
          await onCreate({ title: trimmedTitle, stage: waStage, body: trimmedBody });
        }
      } else if (editingId) {
        await onUpdateEmail(editingId, {
          title: trimmedTitle,
          stage: emailStage,
          subject: trimmedSubject,
          body: trimmedBody,
        });
      } else {
        await onCreateEmail({
          title: trimmedTitle,
          stage: emailStage,
          subject: trimmedSubject,
          body: trimmedBody,
        });
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save template.');
    } finally {
      setSaving(false);
    }
  }

  const waStageLabels = Object.fromEntries(TEMPLATE_STAGES.map((s) => [s.value, s.label]));
  const emailStageLabels = Object.fromEntries(EMAIL_TEMPLATE_STAGES.map((s) => [s.value, s.label]));

  return (
    <div className="space-y-4">
      <div className="inline-flex items-center gap-1 p-1 bg-white/95 border border-emerald-900/15 rounded-md">
        <button
          type="button"
          onClick={() => switchTab('whatsapp')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors tabular-nums ${
            activeTab === 'whatsapp'
              ? 'bg-emerald-900 text-white'
              : 'text-slate-700 hover:bg-emerald-900/5'
          }`}
        >
          WhatsApp templates ({templates.length})
        </button>
        <button
          type="button"
          onClick={() => switchTab('email')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors tabular-nums ${
            activeTab === 'email'
              ? 'bg-emerald-900 text-white'
              : 'text-slate-700 hover:bg-emerald-900/5'
          }`}
        >
          Email templates ({emailTemplates.length})
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white/95 border border-emerald-900/15 rounded-md p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              {editingId
                ? activeTab === 'whatsapp'
                  ? 'Edit WhatsApp template'
                  : 'Edit email template'
                : activeTab === 'whatsapp'
                  ? 'New WhatsApp template'
                  : 'New email template'}
            </h2>
            <p className="text-xs leading-5 text-slate-500">
              Placeholders:{' '}
              <span className="font-mono text-slate-700">{'{{name}}'}</span>,{' '}
              <span className="font-mono text-slate-700">{'{{category}}'}</span>,{' '}
              <span className="font-mono text-slate-700">{'{{advance}}'}</span>,{' '}
              <span className="font-mono text-slate-700">{'{{plan_price}}'}</span>,{' '}
              <span className="font-mono text-slate-700">{'{{plan_days}}'}</span>,{' '}
              <span className="font-mono text-slate-700">{'{{renewal_date}}'}</span>,{' '}
              <span className="font-mono text-slate-700">{'{{days_left}}'}</span>.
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

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1">
              <label htmlFor="tpl-title" className="block text-xs font-medium text-slate-700">
                Template name
              </label>
              <input
                id="tpl-title"
                type="text"
                maxLength={80}
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  activeTab === 'whatsapp' ? 'e.g. Payment reminder' : 'e.g. 7-day renewal notice'
                }
                className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="tpl-stage" className="block text-xs font-medium text-slate-700">
                {activeTab === 'whatsapp' ? 'Suggested status' : 'Suggested trigger'}
              </label>
              {activeTab === 'whatsapp' ? (
                <select
                  id="tpl-stage"
                  value={waStage}
                  onChange={(e) => setWaStage(e.target.value as TemplateStage)}
                  className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
                >
                  {TEMPLATE_STAGES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.value === 'confirmed' ? 'Customer (renewal)' : s.label}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  id="tpl-stage"
                  value={emailStage}
                  onChange={(e) => setEmailStage(e.target.value as EmailTemplateStage)}
                  className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
                >
                  {EMAIL_TEMPLATE_STAGES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {activeTab === 'email' && (
              <div className="space-y-1">
                <label htmlFor="tpl-subject" className="block text-xs font-medium text-slate-700">
                  Subject line
                </label>
                <input
                  id="tpl-subject"
                  type="text"
                  maxLength={200}
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Your ShopSteward plan renews on {{renewal_date}}"
                  className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
                />
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="tpl-body" className="block text-xs font-medium text-slate-700">
                Message
              </label>
              <textarea
                id="tpl-body"
                rows={activeTab === 'email' ? 7 : 5}
                maxLength={activeTab === 'email' ? 4000 : 2000}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Hi {{name}}, following up from ShopSteward..."
                className="w-full p-3 text-sm leading-6 text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900 resize-y"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
              >
                {!editingId && <Plus className="w-3.5 h-3.5" />}
                {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add template'}
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-emerald-900/15 bg-[#0F5132]/[0.04] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {activeTab === 'whatsapp' ? 'Saved WhatsApp templates' : 'Saved email templates'}
            </h2>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {activeTab === 'whatsapp' ? templates.length : emailTemplates.length}
            </span>
          </div>

          {activeTab === 'whatsapp' ? (
            templates.length === 0 ? (
              <p className="px-5 py-10 text-sm text-slate-500 text-center">
                No WhatsApp templates saved yet. Create one on the left to speed up follow-ups.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200">
                {templates.map((t) => (
                  <li key={t.id} className="px-5 py-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900">{t.title}</h3>
                        <p className="text-xs text-slate-500">
                          Default for{' '}
                          {t.stage === 'confirmed'
                            ? 'Customer (renewal)'
                            : (waStageLabels[t.stage] ?? 'General')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {confirmDeleteId === t.id ? (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                await onDelete(t.id);
                                setConfirmDeleteId(null);
                                if (editingId === t.id) resetForm();
                              }}
                              className="text-xs font-medium text-red-700 hover:underline px-1.5 py-1"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-xs text-slate-500 hover:underline px-1.5 py-1"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEditWhatsApp(t)}
                              aria-label={`Edit ${t.title}`}
                              className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(t.id)}
                              aria-label={`Delete ${t.title}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <p className="text-sm leading-6 text-slate-700 whitespace-pre-wrap break-words">
                      {t.body}
                    </p>
                  </li>
                ))}
              </ul>
            )
          ) : emailTemplates.length === 0 ? (
            <p className="px-5 py-10 text-sm text-slate-500 text-center">
              No email templates saved yet. Create one on the left for welcome emails and renewal
              reminders.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {emailTemplates.map((t) => (
                <li key={t.id} className="px-5 py-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900">{t.title}</h3>
                      <p className="text-xs text-slate-500">
                        Default for {emailStageLabels[t.stage] ?? 'General'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {confirmDeleteId === t.id ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteEmail(t.id);
                              setConfirmDeleteId(null);
                              if (editingId === t.id) resetForm();
                            }}
                            className="text-xs font-medium text-red-700 hover:underline px-1.5 py-1"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-xs text-slate-500 hover:underline px-1.5 py-1"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEditEmail(t)}
                            aria-label={`Edit ${t.title}`}
                            className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(t.id)}
                            aria-label={`Delete ${t.title}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <p className="text-xs font-medium text-slate-900">Subject: {t.subject}</p>
                  <p className="text-sm leading-6 text-slate-700 whitespace-pre-wrap break-words">
                    {t.body}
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
