/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Menu, Plus, Search, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  CrmError,
  createLocalRepository,
  createSupabaseRepository,
  type CrmRepository,
} from './lib/crmRepository';
import {
  STATUS_MAP,
  type ActivePage,
  type CreateCustomerInput,
  type Customer,
  type CustomerStatus,
  type SidebarFilter,
  type SortOption,
  type TemplateStage,
  type UpdateCustomerInput,
  type WhatsAppTemplate,
} from './types/crm';
import {
  buildCustomersCsv,
  computeRecommendedNextCall,
  formatINR,
  formatNextCallDisplay,
  getTodayDateString,
  isCustomerDueToday,
  triggerTextDownload,
} from './lib/format';
import { SupabaseSetupView } from './components/SupabaseSetupView';
import { AuthView } from './components/AuthView';
import { Sidebar, type FilterCounts } from './components/Sidebar';
import { QuickAddRow } from './components/QuickAddRow';
import { CustomerCardMobile, CustomerRow } from './components/CustomerRow';
import { NotesDrawer } from './components/NotesDrawer';
import { WhatsAppModal } from './components/WhatsAppModal';
import { TemplatesView } from './components/TemplatesView';

const CATEGORY_DATALIST_ID = 'shopsteward-category-suggestions';

export default function App() {
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [localPreview, setLocalPreview] = useState(false);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [schemaIssue, setSchemaIssue] = useState<'missing_schema' | 'permission_denied' | null>(
    null,
  );
  const [dataError, setDataError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [activePage, setActivePage] = useState<ActivePage>('customers');
  const [activeFilter, setActiveFilter] = useState<SidebarFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('shopsteward_sidebar_collapsed_v1') === '1';
    } catch {
      return false;
    }
  });

  const [notesCustomerId, setNotesCustomerId] = useState<string | null>(null);
  const [whatsAppCustomerId, setWhatsAppCustomerId] = useState<string | null>(null);
  const [highlightedPhone, setHighlightedPhone] = useState<string | null>(null);

  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Supabase auth session listener
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        setAuthReady(true);
      })
      .catch(() => {
        if (!mounted) return;
        setAuthReady(true);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setCustomers([]);
        setTemplates([]);
        setSchemaIssue(null);
        setNotesCustomerId(null);
        setWhatsAppCustomerId(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;

  const repo: CrmRepository | null = useMemo(() => {
    if (isSupabaseConfigured && supabase && userId) {
      return createSupabaseRepository(supabase, userId);
    }
    if (!isSupabaseConfigured && localPreview) {
      return createLocalRepository();
    }
    return null;
  }, [userId, localPreview]);

  const loadWorkspace = useCallback(async () => {
    if (!repo) return;
    setLoadingData(true);
    setDataError(null);
    setSchemaIssue(null);
    try {
      const [customerRows, templateRows] = await Promise.all([
        repo.listCustomers(),
        repo.listTemplates(),
      ]);
      setCustomers(customerRows);
      setTemplates(templateRows);
    } catch (err) {
      if (err instanceof CrmError && err.code === 'MISSING_SCHEMA') {
        setSchemaIssue('missing_schema');
      } else if (err instanceof CrmError && err.code === 'PERMISSION_DENIED') {
        setSchemaIssue('permission_denied');
      } else {
        setDataError(err instanceof Error ? err.message : 'Unable to load customer data.');
      }
    } finally {
      setLoadingData(false);
    }
  }, [repo]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    for (const c of customers) {
      if (c.category.trim()) set.add(c.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [customers]);

  const counts: FilterCounts = useMemo(() => {
    const byStatus: Record<CustomerStatus, number> = {
      new: 0,
      interested: 0,
      hold: 0,
      advance: 0,
      confirmed: 0,
      not_interested: 0,
    };
    let dueToday = 0;
    for (const c of customers) {
      byStatus[c.status] += 1;
      if (isCustomerDueToday(c)) dueToday += 1;
    }
    return {
      all: customers.length,
      due_today: dueToday,
      byStatus,
    };
  }, [customers]);

  const totalAdvanceCollected = useMemo(() => {
    let sum = 0;
    for (const c of customers) {
      if ((c.status === 'advance' || c.status === 'confirmed') && c.advance_amount > 0) {
        sum += c.advance_amount;
      }
    }
    return sum;
  }, [customers]);

  const visibleCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');

    const filtered = customers.filter((c) => {
      if (activeFilter === 'due_today' && !isCustomerDueToday(c)) return false;
      if (activeFilter !== 'all' && activeFilter !== 'due_today' && c.status !== activeFilter) {
        return false;
      }
      if (categoryFilter === '__uncategorized__' && c.category.trim() !== '') return false;
      if (
        categoryFilter !== 'all' &&
        categoryFilter !== '__uncategorized__' &&
        c.category.trim().toLowerCase() !== categoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.category.toLowerCase().includes(q)) return true;
      if (c.phone_display.toLowerCase().includes(q)) return true;
      if (qDigits && c.phone_e164.replace(/\D/g, '').includes(qDigits)) return true;
      if (c.latest_note && c.latest_note.toLowerCase().includes(q)) return true;
      return false;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'newest') return b.created_at.localeCompare(a.created_at);
      if (sortBy === 'oldest_call') {
        if (!a.last_call_at && !b.last_call_at) return b.created_at.localeCompare(a.created_at);
        if (!a.last_call_at) return -1;
        if (!b.last_call_at) return 1;
        return a.last_call_at.localeCompare(b.last_call_at);
      }
      if (sortBy === 'next_followup') {
        if (!a.next_followup_at && !b.next_followup_at) {
          return b.created_at.localeCompare(a.created_at);
        }
        if (!a.next_followup_at) return 1;
        if (!b.next_followup_at) return -1;
        return a.next_followup_at.localeCompare(b.next_followup_at);
      }
      return b.advance_amount - a.advance_amount || b.created_at.localeCompare(a.created_at);
    });
    return sorted;
  }, [customers, activeFilter, categoryFilter, searchQuery, sortBy]);

  const notesCustomer = useMemo(
    () => customers.find((c) => c.id === notesCustomerId) ?? null,
    [customers, notesCustomerId],
  );

  const whatsAppCustomer = useMemo(
    () => customers.find((c) => c.id === whatsAppCustomerId) ?? null,
    [customers, whatsAppCustomerId],
  );

  async function handleCreateCustomer(input: CreateCustomerInput) {
    if (!repo) return;
    let payload = input;
    let autoNext: { date: string; days: number } | null = null;
    if (input.last_call_at && !input.next_followup_at) {
      autoNext = computeRecommendedNextCall({
        status: input.status,
        callAtIso: input.last_call_at,
      });
      if (autoNext) {
        payload = { ...input, next_followup_at: autoNext.date };
      }
    }

    const created = await repo.createCustomer(payload);
    setCustomers((prev) => [created, ...prev]);
    if (
      activeFilter !== 'all' &&
      !(activeFilter === 'due_today' && isCustomerDueToday(created)) &&
      activeFilter !== created.status
    ) {
      showToast(`Added ${created.phone_display} under ${STATUS_MAP[created.status].label}`);
    } else if (autoNext) {
      const label = formatNextCallDisplay(autoNext.date).primary;
      showToast(`Added ${created.phone_display} · next call ${label} (+${autoNext.days}d)`);
    } else {
      showToast(`Added ${created.phone_display}`);
    }
  }

  async function handleUpdateCustomer(id: string, patch: UpdateCustomerInput) {
    if (!repo) return;
    setDataError(null);

    const existing = customers.find((c) => c.id === id);
    let finalPatch: UpdateCustomerInput = patch;
    let scheduledNote: string | null = null;

    if (existing && patch.next_followup_at === undefined) {
      const effectiveStatus = patch.status ?? existing.status;

      if (patch.last_call_at !== undefined) {
        if (patch.last_call_at) {
          const rec = computeRecommendedNextCall({
            status: effectiveStatus,
            callAtIso: patch.last_call_at,
            prevLastCallAt: existing.last_call_at,
            prevNextFollowupAt: existing.next_followup_at,
          });
          if (rec) {
            finalPatch = { ...patch, next_followup_at: rec.date };
            const formatted = formatNextCallDisplay(rec.date).primary;
            scheduledNote = `Next call set for ${formatted} (+${rec.days}d)`;
          }
        }
      } else if (patch.status !== undefined && patch.status !== existing.status) {
        if (patch.status === 'confirmed' || patch.status === 'not_interested') {
          if (existing.next_followup_at) {
            finalPatch = { ...patch, next_followup_at: null };
          }
        } else if (existing.last_call_at && !existing.next_followup_at) {
          const rec = computeRecommendedNextCall({
            status: patch.status,
            callAtIso: existing.last_call_at,
          });
          if (rec) {
            finalPatch = { ...patch, next_followup_at: rec.date };
            const formatted = formatNextCallDisplay(rec.date).primary;
            scheduledNote = `Next call set for ${formatted} (+${rec.days}d)`;
          }
        }
      }
    }

    try {
      const updated = await repo.updateCustomer(id, finalPatch);
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...updated,
                notes_count: c.notes_count,
                latest_note: c.latest_note,
                latest_note_at: c.latest_note_at,
              }
            : c,
        ),
      );
      if (scheduledNote) {
        showToast(scheduledNote);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Could not update customer.');
      throw err;
    }
  }

  async function handleDeleteCustomer(id: string) {
    if (!repo) return;
    setDataError(null);
    try {
      await repo.deleteCustomer(id);
      setCustomers((prev) => prev.filter((c) => c.id !== id));
      if (notesCustomerId === id) setNotesCustomerId(null);
      if (whatsAppCustomerId === id) setWhatsAppCustomerId(null);
      showToast('Customer deleted');
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Could not delete customer.');
    }
  }

  function handleNotesChanged(
    customerId: string,
    summary: { count: number; latest: string | null; latestAt: string | null },
  ) {
    setCustomers((prev) =>
      prev.map((c) =>
        c.id === customerId
          ? {
              ...c,
              notes_count: summary.count,
              latest_note: summary.latest,
              latest_note_at: summary.latestAt,
            }
          : c,
      ),
    );
  }

  async function handleLogWhatsApp(input: {
    customerId: string;
    status: 'opened' | 'copied';
    templateTitle: string;
    messageBody: string;
  }) {
    if (!repo) return;
    try {
      const entry = await repo.addWhatsAppLog(input);
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === input.customerId ? { ...c, last_whatsapp_at: entry.created_at } : c,
        ),
      );
    } catch {
      // Non-blocking: do not stop the user from messaging on WhatsApp.
    }
  }

  async function handleCreateTemplate(input: {
    title: string;
    stage: TemplateStage;
    body: string;
  }) {
    if (!repo) return;
    const created = await repo.createTemplate(input);
    setTemplates((prev) => [...prev, created]);
    showToast('Template saved');
  }

  async function handleUpdateTemplate(
    id: string,
    patch: { title: string; stage: TemplateStage; body: string },
  ) {
    if (!repo) return;
    const updated = await repo.updateTemplate(id, patch);
    setTemplates((prev) => prev.map((t) => (t.id === id ? updated : t)));
    showToast('Template updated');
  }

  async function handleDeleteTemplate(id: string) {
    if (!repo) return;
    await repo.deleteTemplate(id);
    setTemplates((prev) => prev.filter((t) => t.id !== id));
    showToast('Template deleted');
  }

  function handleExportCsv() {
    const source = visibleCustomers.length > 0 ? visibleCustomers : customers;
    if (source.length === 0) {
      showToast('No customers to export yet');
      return;
    }
    const csv = buildCustomersCsv(source);
    triggerTextDownload(
      `shopsteward-customers-${getTodayDateString()}.csv`,
      csv,
      'text/csv;charset=utf-8',
    );
    showToast(`Exported ${source.length} ${source.length === 1 ? 'row' : 'rows'}`);
  }

  function handleHighlightDuplicate(phoneE164: string) {
    setActivePage('customers');
    setActiveFilter('all');
    setCategoryFilter('all');
    setSearchQuery('');
    setHighlightedPhone(phoneE164);
    window.setTimeout(() => setHighlightedPhone(null), 4000);
  }

  async function handleSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
  }

  function focusQuickAdd() {
    setActivePage('customers');
    window.setTimeout(() => {
      phoneInputRef.current?.focus();
      phoneInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  }

  // Gate 1: Waiting for Supabase auth session check
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm text-slate-500">Loading ShopSteward...</p>
      </div>
    );
  }

  // Gate 2: Supabase env vars not configured yet
  if (!isSupabaseConfigured && !localPreview) {
    return (
      <SupabaseSetupView
        variant="missing_env"
        onContinueLocal={() => setLocalPreview(true)}
      />
    );
  }

  // Gate 3: Supabase configured, user not signed in
  if (isSupabaseConfigured && !session) {
    return <AuthView />;
  }

  // Gate 4: Signed in to Supabase, tables missing or permissions incomplete
  if (schemaIssue) {
    return (
      <SupabaseSetupView
        variant={schemaIssue}
        userEmail={session?.user.email ?? null}
        onRetrySchema={() => void loadWorkspace()}
        onSignOut={() => void handleSignOut()}
        retrying={loadingData}
      />
    );
  }

  const breadcrumbLabel =
    activePage === 'templates'
      ? 'WhatsApp templates'
      : activeFilter === 'all'
        ? 'All customers'
        : activeFilter === 'due_today'
          ? 'Due today'
          : STATUS_MAP[activeFilter].label;

  const hasActiveFilters =
    activeFilter !== 'all' || categoryFilter !== 'all' || searchQuery.trim().length > 0;

  function handleToggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('shopsteward_sidebar_collapsed_v1', next ? '1' : '0');
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }

  return (
    <div className="min-h-screen flex bg-white text-slate-900">
      <datalist id={CATEGORY_DATALIST_ID}>
        {uniqueCategories.map((cat) => (
          <option key={cat} value={cat} />
        ))}
      </datalist>

      <Sidebar
        activePage={activePage}
        activeFilter={activeFilter}
        counts={counts}
        userEmail={session?.user.email ?? null}
        isLocalPreview={!isSupabaseConfigured && localPreview}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onToggleCollapse={handleToggleSidebar}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectFilter={(filter) => {
          setActivePage('customers');
          setActiveFilter(filter);
        }}
        onSelectTemplates={() => setActivePage('templates')}
        onExportCsv={handleExportCsv}
        onSignOut={() => void handleSignOut()}
        onOpenSupabaseSetup={() => setLocalPreview(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col bg-[#86EFAC]/[0.18]">
        {/* Top bar */}
        <header className="h-14 bg-white/85 backdrop-blur-sm border-b border-emerald-900/12 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline">ShopSteward</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{breadcrumbLabel}</h1>
            </div>
          </div>

          <button
            type="button"
            onClick={focusQuickAdd}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
          >
            <Plus className="w-3.5 h-3.5" />
            Add customer
          </button>
        </header>

        <main className="flex-1 w-full px-4 sm:px-6 py-5 space-y-5 max-w-[1600px]">
          {dataError && (
            <div
              role="alert"
              className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md flex items-center justify-between gap-3"
            >
              <span>{dataError}</span>
              <button
                type="button"
                onClick={() => setDataError(null)}
                aria-label="Dismiss error"
                className="p-1 text-red-700 hover:text-red-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activePage === 'templates' ? (
            <TemplatesView
              templates={templates}
              onCreate={handleCreateTemplate}
              onUpdate={handleUpdateTemplate}
              onDelete={handleDeleteTemplate}
            />
          ) : (
            <>
              {/* Flat summary strip faded with brand forest green */}
              <div className="bg-emerald-900/15 border border-emerald-900/15 rounded-md overflow-hidden grid grid-cols-2 sm:grid-cols-4 gap-px">
                <div className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent px-4 py-3.5">
                  <div className="text-xs font-medium text-emerald-950/70">Total customers</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0B2E22] tabular-nums">
                    {counts.all}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveFilter('due_today')}
                  className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
                >
                  <div className="text-xs font-medium text-emerald-950/70">Follow-ups due</div>
                  <div
                    className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
                      counts.due_today > 0 ? 'text-amber-800' : 'text-[#0B2E22]'
                    }`}
                  >
                    {counts.due_today}
                  </div>
                </button>

                <div className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent px-4 py-3.5">
                  <div className="text-xs font-medium text-emerald-950/70">Advance collected</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0F5132] tabular-nums truncate">
                    {formatINR(totalAdvanceCollected)}
                  </div>
                </div>

                <div className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent px-4 py-3.5">
                  <div className="text-xs font-medium text-emerald-950/70">Confirmed</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0B2E22] tabular-nums">
                    {counts.byStatus.confirmed}
                  </div>
                </div>
              </div>

              {/* Quick manual add row */}
              <QuickAddRow
                phoneInputRef={phoneInputRef}
                categorySuggestionsId={CATEGORY_DATALIST_ID}
                onAdd={handleCreateCustomer}
                onHighlightDuplicate={handleHighlightDuplicate}
              />

              {/* Search, category & sort toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search phone, name, category, or note..."
                    aria-label="Search customers"
                    className="w-full h-9 pl-9 pr-8 text-sm text-slate-900 bg-white border border-slate-200 rounded-md placeholder:text-slate-400 focus:outline-none focus:border-emerald-900"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Filter by category"
                    className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-900"
                  >
                    <option value="all">All categories</option>
                    {uniqueCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="__uncategorized__">Uncategorized</option>
                  </select>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    aria-label="Sort customers"
                    className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-900"
                  >
                    <option value="newest">Newest added</option>
                    <option value="oldest_call">Oldest last call</option>
                    <option value="next_followup">Next call</option>
                    <option value="highest_advance">Highest advance</option>
                  </select>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveFilter('all');
                        setCategoryFilter('all');
                        setSearchQuery('');
                      }}
                      className="h-9 px-2.5 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              </div>

              {/* Customer ledger */}
              <div className="bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
                {loadingData ? (
                  <div className="divide-y divide-slate-200">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-14 px-4 flex items-center gap-6">
                        <div className="h-4 w-36 bg-slate-100 rounded animate-pulse" />
                        <div className="h-4 w-28 bg-slate-100 rounded animate-pulse" />
                        <div className="h-4 w-32 bg-slate-100 rounded animate-pulse hidden md:block" />
                        <div className="h-4 w-20 bg-slate-100 rounded animate-pulse hidden md:block" />
                        <div className="h-4 flex-1 bg-slate-100 rounded animate-pulse hidden lg:block" />
                      </div>
                    ))}
                  </div>
                ) : visibleCustomers.length === 0 ? (
                  <div className="px-6 py-16 text-center space-y-3">
                    <h2 className="text-base font-semibold text-slate-900">
                      {customers.length === 0
                        ? 'No customers logged yet'
                        : 'No matching customers'}
                    </h2>
                    <p className="text-sm text-slate-500 max-w-md mx-auto">
                      {customers.length === 0
                        ? 'Type a +91 phone number and category in the bar above to create your first row. Every entry supports inline status updates, INR advances, timestamped notes, and WhatsApp.'
                        : 'Try clearing your search or switching to another status or category filter.'}
                    </p>
                    <div className="pt-1">
                      {customers.length === 0 ? (
                        <button
                          type="button"
                          onClick={focusQuickAdd}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                          Add first customer
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveFilter('all');
                            setCategoryFilter('all');
                            setSearchQuery('');
                          }}
                          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
                        >
                          Reset filters
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Desktop & tablet table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full border-collapse text-left">
                        <thead>
                          <tr className="border-b border-emerald-900/15 bg-[#0F5132]/[0.05] text-xs font-semibold text-emerald-950/75">
                            <th scope="col" className="py-2.5 pl-4 pr-3 whitespace-nowrap">
                              Phone number
                            </th>
                            <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                              Category
                            </th>
                            <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                              Last call
                            </th>
                            <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                              Next call
                            </th>
                            <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                              Status
                            </th>
                            <th scope="col" className="py-2.5 px-3 text-right whitespace-nowrap">
                              Advance (₹)
                            </th>
                            <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                              Notes
                            </th>
                            <th scope="col" className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleCustomers.map((customer) => (
                            <CustomerRow
                              key={customer.id}
                              customer={customer}
                              highlighted={highlightedPhone === customer.phone_e164}
                              categorySuggestionsId={CATEGORY_DATALIST_ID}
                              onUpdate={handleUpdateCustomer}
                              onDelete={handleDeleteCustomer}
                              onOpenNotes={(c) => setNotesCustomerId(c.id)}
                              onOpenWhatsApp={(c) => setWhatsAppCustomerId(c.id)}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile stacked rows */}
                    <div className="md:hidden">
                      {visibleCustomers.map((customer) => (
                        <CustomerCardMobile
                          key={customer.id}
                          customer={customer}
                          highlighted={highlightedPhone === customer.phone_e164}
                          categorySuggestionsId={CATEGORY_DATALIST_ID}
                          onUpdate={handleUpdateCustomer}
                          onDelete={handleDeleteCustomer}
                          onOpenNotes={(c) => setNotesCustomerId(c.id)}
                          onOpenWhatsApp={(c) => setWhatsAppCustomerId(c.id)}
                        />
                      ))}
                    </div>

                    <div className="px-4 py-2.5 border-t border-emerald-900/12 bg-[#0F5132]/[0.03] text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                      <span className="tabular-nums">
                        Showing {visibleCustomers.length} of {customers.length}{' '}
                        {customers.length === 1 ? 'customer' : 'customers'}
                      </span>
                      <span className="hidden md:inline text-emerald-950/70">
                        Auto next call: New 1-3-7-14d · Interested 2-4-7-14d · Advance 3d · Hold 7-14d
                      </span>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {repo && (
        <NotesDrawer
          customer={notesCustomer}
          repo={repo}
          categorySuggestionsId={CATEGORY_DATALIST_ID}
          onClose={() => setNotesCustomerId(null)}
          onUpdateCustomer={handleUpdateCustomer}
          onNotesChanged={handleNotesChanged}
          onOpenWhatsApp={(c) => setWhatsAppCustomerId(c.id)}
        />
      )}

      <WhatsAppModal
        customer={whatsAppCustomer}
        templates={templates}
        onClose={() => setWhatsAppCustomerId(null)}
        onLogOutreach={handleLogWhatsApp}
        onManageTemplates={() => setActivePage('templates')}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
