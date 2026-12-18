import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { TEMPLATE_STAGES, type TemplateStage, type WhatsAppTemplate } from '../types/crm';

interface TemplatesViewProps {
  templates: WhatsAppTemplate[];
  onCreate: (input: { title: string; stage: TemplateStage; body: string }) => Promise<void>;
  onUpdate: (
    id: string,
    patch: { title: string; stage: TemplateStage; body: string },
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function TemplatesView({ templates, onCreate, onUpdate, onDelete }: TemplatesViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [stage, setStage] = useState<TemplateStage>('general');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function startEdit(t: WhatsAppTemplate) {
    setEditingId(t.id);
    setTitle(t.title);
    setStage(t.stage);
    setBody(t.body);
    setError(null);
  }

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setStage('general');
    setBody('');
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    if (!trimmedTitle || !trimmedBody) {
      setError('Enter both a template name and a message.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        await onUpdate(editingId, { title: trimmedTitle, stage, body: trimmedBody });
      } else {
        await onCreate({ title: trimmedTitle, stage, body: trimmedBody });
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save template.');
    } finally {
      setSaving(false);
    }
  }

  const stageLabelMap = Object.fromEntries(TEMPLATE_STAGES.map((s) => [s.value, s.label]));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">
            {editingId ? 'Edit template' : 'New WhatsApp template'}
          </h2>
          <p className="text-xs leading-5 text-slate-500">
            Use placeholders{' '}
            <span className="font-mono text-slate-700">{'{{name}}'}</span>,{' '}
            <span className="font-mono text-slate-700">{'{{category}}'}</span>, and{' '}
            <span className="font-mono text-slate-700">{'{{advance}}'}</span> to fill in customer
            details automatically.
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
              placeholder="e.g. Payment reminder"
              className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="tpl-stage" className="block text-xs font-medium text-slate-700">
              Suggested status
            </label>
            <select
              id="tpl-stage"
              value={stage}
              onChange={(e) => setStage(e.target.value as TemplateStage)}
              className="w-full h-10 px-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus:border-emerald-900"
            >
              {TEMPLATE_STAGES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="tpl-body" className="block text-xs font-medium text-slate-700">
              Message
            </label>
            <textarea
              id="tpl-body"
              rows={5}
              maxLength={2000}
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

      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Saved templates</h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums">{templates.length}</span>
        </div>

        {templates.length === 0 ? (
          <p className="px-5 py-10 text-sm text-slate-500 text-center">
            No templates saved yet. Create one on the left to speed up WhatsApp follow-ups.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {templates.map((t) => (
              <li key={t.id} className="px-5 py-4 space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900">{t.title}</h3>
                    <p className="text-xs text-slate-500">
                      Default for {stageLabelMap[t.stage] ?? 'General'}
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
                          onClick={() => startEdit(t)}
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
        )}
      </div>
    </div>
  );
}
