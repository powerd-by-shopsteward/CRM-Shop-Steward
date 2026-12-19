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
  type CustomerSortOption,
  type CustomerSubFilter,
  type EmailTemplate,
  type EmailTemplateStage,
  type LeadStatus,
  type SidebarFilter,
  type SortOption,
  type TemplateStage,
  type UpdateCustomerInput,
  type WhatsAppTemplate,
} from './types/crm';
import {
  addDaysToDateString,
  buildCustomersCsv,
  buildPayingCustomersCsv,
  computeRecommendedNextCall,
  formatCalendarDate,
  formatINR,
  formatNextCallDisplay,
  getSubscriptionStatus,
  getTodayDateString,
  isCustomerDueToday,
  triggerTextDownload,
} from './lib/format';
import { SupabaseSetupView } from './components/SupabaseSetupView';
import { AuthView } from './components/AuthView';
import { Sidebar, type FilterCounts } from './components/Sidebar';
import { QuickAddRow } from './components/QuickAddRow';
import { CustomerCardMobile, CustomerRow } from './components/CustomerRow';
import {
  PayingCustomerCardMobile,
  PayingCustomerRow,
  QuickAddCustomerRow,
} from './components/PayingCustomerRow';
import { NotesDrawer } from './components/NotesDrawer';
import { WhatsAppModal } from './components/WhatsAppModal';
import { DeliverModal } from './components/DeliverModal';
import { EmailModal } from './components/EmailModal';
import { TemplatesView } from './components/TemplatesView';
import { BrandLogo } from './components/BrandLogo';
import { RestaurantsView } from './components/RestaurantsView';
import { RestaurantEmailModal } from './components/RestaurantEmailModal';
import { TodayDashboard } from './components/TodayDashboard';
import {
  fetchRestaurants,
  isRestaurantUrgent,
  type ShopStewardRestaurant,
} from './lib/restaurantRepository';

const CATEGORY_DATALIST_ID = 'shopsteward-category-suggestions';
const ACTIVE_PAGE_STORAGE_KEY = 'shopsteward_active_page_v1';
const VALID_ACTIVE_PAGES = new Set<ActivePage>([
  'today',
  'leads',
  'customers',
  'restaurants',
  'templates',
]);

function readSavedActivePage(): ActivePage {
  try {
    const saved = window.localStorage.getItem(ACTIVE_PAGE_STORAGE_KEY);
    if (saved && VALID_ACTIVE_PAGES.has(saved as ActivePage)) {
      return saved as ActivePage;
    }
  } catch {
    // Ignore storage errors.
  }
  return 'today';
}

export default function App() {
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [localPreview, setLocalPreview] = useState(false);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplate[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [schemaIssue, setSchemaIssue] = useState<'missing_schema' | 'permission_denied' | null>(
    null,
  );
  const [dataError, setDataError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [activePage, setActivePage] = useState<ActivePage>(() => readSavedActivePage());
  const [restaurantExportSignal, setRestaurantExportSignal] = useState(0);
  const [restaurants, setRestaurants] = useState<ShopStewardRestaurant[]>([]);
  const [restaurantsLoading, setRestaurantsLoading] = useState(false);
  const [restaurantsRefreshing, setRestaurantsRefreshing] = useState(false);
  const [restaurantsError, setRestaurantsError] = useState<string | null>(null);
  const [emailRestaurantId, setEmailRestaurantId] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_PAGE_STORAGE_KEY, activePage);
    } catch {
      // Ignore storage errors.
    }
  }, [activePage]);
  const [activeFilter, setActiveFilter] = useState<SidebarFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [customerSubFilter, setCustomerSubFilter] = useState<CustomerSubFilter>('all');
  const [customerCategoryFilter, setCustomerCategoryFilter] = useState<string>('all');
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerSortBy, setCustomerSortBy] = useState<CustomerSortOption>('renewing_soon');

  const [templatesInitialTab, setTemplatesInitialTab] = useState<'whatsapp' | 'email'>('whatsapp');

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
  const [emailCustomerId, setEmailCustomerId] = useState<string | null>(null);
  const [deliverTarget, setDeliverTarget] = useState<{
    customer: Customer;
    mode: 'deliver' | 'renew' | 'start';
  } | null>(null);
  const [highlightedPhone, setHighlightedPhone] = useState<string | null>(null);

  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const customerPhoneInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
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
        setEmailTemplates([]);
        setSchemaIssue(null);
        setNotesCustomerId(null);
        setWhatsAppCustomerId(null);
        setEmailCustomerId(null);
        setEmailRestaurantId(null);
        setDeliverTarget(null);
        setRestaurants([]);
        setRestaurantsError(null);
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

  const loadRestaurants = useCallback(
    async (isManualRefresh = false) => {
      if (!isSupabaseConfigured || !userId) {
        setRestaurantsLoading(false);
        setRestaurantsRefreshing(false);
        return;
      }
      if (isManualRefresh) {
        setRestaurantsRefreshing(true);
      } else {
        setRestaurantsLoading(true);
      }
      setRestaurantsError(null);
      try {
        const data = await fetchRestaurants();
        setRestaurants(data);
        if (isManualRefresh) {
          showToast('Restaurants refreshed');
        }
      } catch (err) {
        setRestaurantsError(
          err instanceof Error ? err.message : 'Unable to load restaurants from Supabase.',
        );
      } finally {
        setRestaurantsLoading(false);
        setRestaurantsRefreshing(false);
      }
    },
    [userId, showToast],
  );

  const loadWorkspace = useCallback(async () => {
    if (!repo) return;
    setLoadingData(true);
    setDataError(null);
    setSchemaIssue(null);
    try {
      const [customerRows, templateRows, emailTemplateRows] = await Promise.all([
        repo.listCustomers(),
        repo.listTemplates(),
        repo.listEmailTemplates(),
      ]);
      setCustomers(customerRows);
      setTemplates(templateRows);
      setEmailTemplates(emailTemplateRows);
    } catch (err) {
      if (err instanceof CrmError && err.code === 'MISSING_SCHEMA') {
        setSchemaIssue('missing_schema');
      } else if (err instanceof CrmError && err.code === 'PERMISSION_DENIED') {
        setSchemaIssue('permission_denied');
      } else {
        setDataError(err instanceof Error ? err.message : 'Unable to load workspace data.');
      }
    } finally {
      setLoadingData(false);
    }
  }, [repo]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (isSupabaseConfigured && userId) {
      void loadRestaurants(false);
    }
  }, [userId, loadRestaurants]);

  const leads = useMemo(
    () => customers.filter((c) => c.status !== 'confirmed'),
    [customers],
  );

  const payingCustomers = useMemo(
    () => customers.filter((c) => c.status === 'confirmed'),
    [customers],
  );

  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    for (const c of customers) {
      if (c.category.trim()) set.add(c.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [customers]);

  const customerStats = useMemo(() => {
    let active = 0;
    let renewingSoon = 0;
    let expired = 0;
    let totalValue = 0;
    for (const c of payingCustomers) {
      const sub = getSubscriptionStatus(c);
      if (sub.state === 'active') active += 1;
      else if (sub.state === 'renewing_soon') renewingSoon += 1;
      else if (sub.state === 'expired') expired += 1;
      if (c.subscription_price > 0) totalValue += c.subscription_price;
    }
    return {
      total: payingCustomers.length,
      active,
      renewingSoon,
      expired,
      totalValue,
    };
  }, [payingCustomers]);

  const restaurantsUrgentCount = useMemo(() => {
    const today = getTodayDateString();
    let count = 0;
    for (const r of restaurants) {
      if (isRestaurantUrgent(r, today)) count += 1;
    }
    return count;
  }, [restaurants]);

  const counts: FilterCounts = useMemo(() => {
    const byStatus: Record<LeadStatus, number> = {
      new: 0,
      interested: 0,
      hold: 0,
      advance: 0,
      not_interested: 0,
    };
    let dueToday = 0;
    for (const c of leads) {
      const key = c.status as LeadStatus;
      byStatus[key] += 1;
      if (isCustomerDueToday(c)) dueToday += 1;
    }
    const renewingOrExpired = customerStats.renewingSoon + customerStats.expired;
    return {
      todayUrgent: dueToday + renewingOrExpired + restaurantsUrgentCount,
      all: leads.length,
      due_today: dueToday,
      customers: payingCustomers.length,
      renewingOrExpired,
      restaurantsUrgent: restaurantsUrgentCount,
      byStatus,
    };
  }, [
    leads,
    payingCustomers.length,
    customerStats.renewingSoon,
    customerStats.expired,
    restaurantsUrgentCount,
  ]);

  const totalAdvanceCollected = useMemo(() => {
    let sum = 0;
    for (const c of customers) {
      if ((c.status === 'advance' || c.status === 'confirmed') && c.advance_amount > 0) {
        sum += c.advance_amount;
      }
    }
    return sum;
  }, [customers]);

  const visibleLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');

    const filtered = leads.filter((c) => {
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
  }, [leads, activeFilter, categoryFilter, searchQuery, sortBy]);

  const visiblePayingCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');

    const filtered = payingCustomers.filter((c) => {
      if (customerSubFilter !== 'all') {
        const sub = getSubscriptionStatus(c);
        if (sub.state !== customerSubFilter) return false;
      }
      if (customerCategoryFilter === '__uncategorized__' && c.category.trim() !== '') return false;
      if (
        customerCategoryFilter !== 'all' &&
        customerCategoryFilter !== '__uncategorized__' &&
        c.category.trim().toLowerCase() !== customerCategoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.email.toLowerCase().includes(q)) return true;
      if (c.category.toLowerCase().includes(q)) return true;
      if (c.phone_display.toLowerCase().includes(q)) return true;
      if (qDigits && c.phone_e164.replace(/\D/g, '').includes(qDigits)) return true;
      if (c.latest_note && c.latest_note.toLowerCase().includes(q)) return true;
      return false;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (customerSortBy === 'renewing_soon') {
        if (!a.subscription_renews_at && !b.subscription_renews_at) {
          return (b.delivered_at ?? b.created_at).localeCompare(a.delivered_at ?? a.created_at);
        }
        if (!a.subscription_renews_at) return 1;
        if (!b.subscription_renews_at) return -1;
        return a.subscription_renews_at.localeCompare(b.subscription_renews_at);
      }
      if (customerSortBy === 'newest_delivered') {
        return (b.delivered_at ?? b.created_at).localeCompare(a.delivered_at ?? a.created_at);
      }
      return (
        b.subscription_price - a.subscription_price ||
        (b.delivered_at ?? b.created_at).localeCompare(a.delivered_at ?? a.created_at)
      );
    });
    return sorted;
  }, [
    payingCustomers,
    customerSubFilter,
    customerCategoryFilter,
    customerSearch,
    customerSortBy,
  ]);

  const notesCustomer = useMemo(
    () => customers.find((c) => c.id === notesCustomerId) ?? null,
    [customers, notesCustomerId],
  );

  const whatsAppCustomer = useMemo(
    () => customers.find((c) => c.id === whatsAppCustomerId) ?? null,
    [customers, whatsAppCustomerId],
  );

  // Guard: Email modal only opens for paying customers (never for leads).
  const emailCustomer = useMemo(
    () =>
      customers.find((c) => c.id === emailCustomerId && c.status === 'confirmed') ?? null,
    [customers, emailCustomerId],
  );

  async function handleCreateCustomer(input: CreateCustomerInput) {
    if (!repo) return;
    let payload = input;
    let autoNext: { date: string; days: number } | null = null;
    if (input.status !== 'confirmed' && input.last_call_at && !input.next_followup_at) {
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

    if (created.status === 'confirmed') {
      if (created.subscription_renews_at && created.subscription_days > 0) {
        showToast(
          `Added customer ${created.phone_display} · ${created.subscription_days}-day plan started`,
        );
      } else {
        showToast(`Added customer ${created.phone_display}`);
      }
      return;
    }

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
      if (existing?.status === 'confirmed' && patch.status && patch.status !== 'confirmed') {
        showToast('Moved back to All leads');
      } else if (scheduledNote) {
        showToast(scheduledNote);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Could not update record.');
      throw err;
    }
  }

  async function handleConfirmDeliverOrRenew(price: number, days: number, startDate: string) {
    if (!repo || !deliverTarget) return;
    const { customer: target, mode } = deliverTarget;
    const renewsAt = addDaysToDateString(startDate, days);
    const nowIso = new Date().toISOString();

    const patch: UpdateCustomerInput = {
      status: 'confirmed',
      subscription_price: price,
      subscription_days: days,
      subscription_start_at: startDate,
      subscription_renews_at: renewsAt,
      next_followup_at: null,
    };
    if (mode === 'deliver' || !target.delivered_at) {
      patch.delivered_at = nowIso;
    }

    const updated = await repo.updateCustomer(target.id, patch);

    const renewalLabel = formatCalendarDate(renewsAt);
    const noteBody =
      mode === 'deliver'
        ? `Delivered & moved to Customers. Subscription: ${formatINR(price)} for ${days} ${
            days === 1 ? 'day' : 'days'
          } (renews ${renewalLabel}).`
        : mode === 'renew'
          ? `Subscription renewed: ${formatINR(price)} for ${days} ${
              days === 1 ? 'day' : 'days'
            } (starts ${formatCalendarDate(startDate)}, renews ${renewalLabel}).`
          : `Subscription started: ${formatINR(price)} for ${days} ${
              days === 1 ? 'day' : 'days'
            } (renews ${renewalLabel}).`;

    let createdNote: { body: string; created_at: string } | null = null;
    try {
      const note = await repo.addNote(target.id, noteBody);
      createdNote = { body: note.body, created_at: note.created_at };
    } catch {
      // Non-blocking: subscription change is already saved.
    }

    setCustomers((prev) =>
      prev.map((c) =>
        c.id === target.id
          ? {
              ...updated,
              notes_count: c.notes_count + (createdNote ? 1 : 0),
              latest_note: createdNote ? createdNote.body : c.latest_note,
              latest_note_at: createdNote ? createdNote.created_at : c.latest_note_at,
            }
          : c,
      ),
    );

    if (mode === 'deliver') {
      showToast(`Moved to Customers · ${days}-day countdown started`);
    } else if (mode === 'renew') {
      showToast(`Subscription renewed until ${renewalLabel}`);
    } else {
      showToast(`Subscription started · ${days} days`);
    }
  }

  async function handleDeleteCustomer(id: string) {
    if (!repo) return;
    const existing = customers.find((c) => c.id === id);
    setDataError(null);
    try {
      await repo.deleteCustomer(id);
      setCustomers((prev) => prev.filter((c) => c.id !== id));
      if (notesCustomerId === id) setNotesCustomerId(null);
      if (whatsAppCustomerId === id) setWhatsAppCustomerId(null);
      if (emailCustomerId === id) setEmailCustomerId(null);
      if (deliverTarget?.customer.id === id) setDeliverTarget(null);
      showToast(existing?.status === 'confirmed' ? 'Customer deleted' : 'Lead deleted');
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Could not delete record.');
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

  async function handleLogEmail(input: {
    customerId: string;
    channel: 'mail_app' | 'gmail' | 'copied';
    templateTitle: string;
    subject: string;
    messageBody: string;
  }) {
    if (!repo) return;
    try {
      const entry = await repo.addEmailLog(input);
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === input.customerId ? { ...c, last_email_at: entry.created_at } : c,
        ),
      );
    } catch {
      // Non-blocking: do not stop the user from opening Gmail or Mail app.
    }
  }

  async function handleSaveCustomerEmail(customerId: string, email: string) {
    await handleUpdateCustomer(customerId, { email });
  }

  async function handleCreateTemplate(input: {
    title: string;
    stage: TemplateStage;
    body: string;
  }) {
    if (!repo) return;
    const created = await repo.createTemplate(input);
    setTemplates((prev) => [...prev, created]);
    showToast('WhatsApp template saved');
  }

  async function handleUpdateTemplate(
    id: string,
    patch: { title: string; stage: TemplateStage; body: string },
  ) {
    if (!repo) return;
    const updated = await repo.updateTemplate(id, patch);
    setTemplates((prev) => prev.map((t) => (t.id === id ? updated : t)));
    showToast('WhatsApp template updated');
  }

  async function handleDeleteTemplate(id: string) {
    if (!repo) return;
    await repo.deleteTemplate(id);
    setTemplates((prev) => prev.filter((t) => t.id !== id));
    showToast('WhatsApp template deleted');
  }

  async function handleCreateEmailTemplate(input: {
    title: string;
    stage: EmailTemplateStage;
    subject: string;
    body: string;
  }) {
    if (!repo) return;
    const created = await repo.createEmailTemplate(input);
    setEmailTemplates((prev) => [...prev, created]);
    showToast('Email template saved');
  }

  async function handleUpdateEmailTemplate(
    id: string,
    patch: { title: string; stage: EmailTemplateStage; subject: string; body: string },
  ) {
    if (!repo) return;
    const updated = await repo.updateEmailTemplate(id, patch);
    setEmailTemplates((prev) => prev.map((t) => (t.id === id ? updated : t)));
    showToast('Email template updated');
  }

  async function handleDeleteEmailTemplate(id: string) {
    if (!repo) return;
    await repo.deleteEmailTemplate(id);
    setEmailTemplates((prev) => prev.filter((t) => t.id !== id));
    showToast('Email template deleted');
  }

  function handleExportCsv() {
    if (activePage === 'restaurants') {
      setRestaurantExportSignal((n) => n + 1);
      return;
    }
    const today = getTodayDateString();
    if (activePage === 'customers') {
      const source =
        visiblePayingCustomers.length > 0 ? visiblePayingCustomers : payingCustomers;
      if (source.length === 0) {
        showToast('No customers to export yet');
        return;
      }
      const csv = buildPayingCustomersCsv(source);
      triggerTextDownload(
        `shopsteward-customers-${today}.csv`,
        csv,
        'text/csv;charset=utf-8',
      );
      showToast(`Exported ${source.length} ${source.length === 1 ? 'customer' : 'customers'}`);
      return;
    }

    const source = visibleLeads.length > 0 ? visibleLeads : leads;
    if (source.length === 0) {
      showToast('No leads to export yet');
      return;
    }
    const csv = buildCustomersCsv(source);
    triggerTextDownload(`shopsteward-leads-${today}.csv`, csv, 'text/csv;charset=utf-8');
    showToast(`Exported ${source.length} ${source.length === 1 ? 'lead' : 'leads'}`);
  }

  function handleHighlightDuplicate(phoneE164: string) {
    const existing = customers.find((c) => c.phone_e164 === phoneE164);
    if (existing?.status === 'confirmed') {
      setActivePage('customers');
      setCustomerSubFilter('all');
      setCustomerCategoryFilter('all');
      setCustomerSearch('');
    } else {
      setActivePage('leads');
      setActiveFilter('all');
      setCategoryFilter('all');
      setSearchQuery('');
    }
    setHighlightedPhone(phoneE164);
    window.setTimeout(() => setHighlightedPhone(null), 4000);
  }

  async function handleSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
  }

  function focusPrimaryQuickAdd() {
    if (activePage === 'customers') {
      window.setTimeout(() => {
        customerPhoneInputRef.current?.focus();
        customerPhoneInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 30);
      return;
    }
    setActivePage('leads');
    window.setTimeout(() => {
      phoneInputRef.current?.focus();
      phoneInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  }

  // Gate 1: Waiting for Supabase auth session check
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-6">
        <BrandLogo size="lg" />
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

  // Gate 4: Signed in to Supabase, tables/columns missing or permissions incomplete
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
    activePage === 'today'
      ? 'Today'
      : activePage === 'templates'
        ? 'Templates'
        : activePage === 'restaurants'
          ? 'Shop Steward Restaurant'
          : activePage === 'customers'
            ? 'Customers'
            : activeFilter === 'all'
              ? 'All leads'
              : activeFilter === 'due_today'
                ? 'Due today'
                : STATUS_MAP[activeFilter].label;

  const hasActiveLeadFilters =
    activeFilter !== 'all' || categoryFilter !== 'all' || searchQuery.trim().length > 0;

  const hasActiveCustomerFilters =
    customerSubFilter !== 'all' ||
    customerCategoryFilter !== 'all' ||
    customerSearch.trim().length > 0;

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

  const subFilterTabs: { value: CustomerSubFilter; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: customerStats.total },
    { value: 'active', label: 'Active', count: customerStats.active },
    { value: 'renewing_soon', label: 'Renewing soon', count: customerStats.renewingSoon },
    { value: 'expired', label: 'Expired', count: customerStats.expired },
  ];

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
        onSelectToday={() => setActivePage('today')}
        onSelectFilter={(filter) => {
          setActivePage('leads');
          setActiveFilter(filter);
        }}
        onSelectCustomers={() => setActivePage('customers')}
        onSelectRestaurants={() => setActivePage('restaurants')}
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
              <BrandLogo size="xs" decorative className="lg:hidden" />
              <span className="text-slate-500 hidden sm:inline">ShopSteward</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{breadcrumbLabel}</h1>
            </div>
          </div>

          {activePage !== 'restaurants' && (
            <button
              type="button"
              onClick={focusPrimaryQuickAdd}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
            >
              <Plus className="w-3.5 h-3.5" />
              {activePage === 'customers' ? 'Add customer' : 'Add lead'}
            </button>
          )}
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

          {activePage === 'today' ? (
            <TodayDashboard
              leads={leads}
              payingCustomers={payingCustomers}
              restaurants={restaurants}
              restaurantsLoading={restaurantsLoading}
              restaurantsError={restaurantsError}
              onRetryRestaurants={() => void loadRestaurants(true)}
              onNavigateLeadsDue={() => {
                setActiveFilter('due_today');
                setActivePage('leads');
              }}
              onNavigateLeadStatus={(status) => {
                setActiveFilter(status);
                setActivePage('leads');
              }}
              onNavigateCustomers={(filter) => {
                setCustomerSubFilter(filter);
                setActivePage('customers');
              }}
              onNavigateRestaurants={() => setActivePage('restaurants')}
              onAddLead={focusPrimaryQuickAdd}
              onOpenNotes={(c) => setNotesCustomerId(c.id)}
              onOpenWhatsApp={(c) => setWhatsAppCustomerId(c.id)}
              onOpenCustomerEmail={(c) => setEmailCustomerId(c.id)}
              onRenewCustomer={(c) => setDeliverTarget({ customer: c, mode: 'renew' })}
              onDeliverLead={(c) => setDeliverTarget({ customer: c, mode: 'deliver' })}
              onOpenRestaurantEmail={(r) => setEmailRestaurantId(r.user_id)}
              onOpenSupabaseSetup={() => setLocalPreview(false)}
            />
          ) : activePage === 'restaurants' ? (
            <RestaurantsView
              rows={restaurants}
              loading={restaurantsLoading}
              refreshing={restaurantsRefreshing}
              error={restaurantsError}
              exportSignal={restaurantExportSignal}
              onRefresh={() => void loadRestaurants(true)}
              onRestaurantUpdated={(updated) =>
                setRestaurants((prev) =>
                  prev.map((r) => (r.user_id === updated.user_id ? updated : r)),
                )
              }
              onOpenEmail={(r) => setEmailRestaurantId(r.user_id)}
              onToast={showToast}
              onOpenSupabaseSetup={() => setLocalPreview(false)}
            />
          ) : activePage === 'templates' ? (
            <TemplatesView
              initialTab={templatesInitialTab}
              templates={templates}
              emailTemplates={emailTemplates}
              onCreate={handleCreateTemplate}
              onUpdate={handleUpdateTemplate}
              onDelete={handleDeleteTemplate}
              onCreateEmail={handleCreateEmailTemplate}
              onUpdateEmail={handleUpdateEmailTemplate}
              onDeleteEmail={handleDeleteEmailTemplate}
            />
          ) : activePage === 'customers' ? (
            <>
              {/* Customers summary strip */}
              <div className="bg-emerald-900/15 border border-emerald-900/15 rounded-md overflow-hidden grid grid-cols-2 sm:grid-cols-4 gap-px">
                <button
                  type="button"
                  onClick={() => setCustomerSubFilter('all')}
                  className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
                >
                  <div className="text-xs font-medium text-emerald-950/70">Total customers</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0B2E22] tabular-nums">
                    {customerStats.total}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCustomerSubFilter('renewing_soon')}
                  className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
                >
                  <div className="text-xs font-medium text-emerald-950/70">Renewing soon</div>
                  <div
                    className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
                      customerStats.renewingSoon > 0 ? 'text-amber-800' : 'text-[#0B2E22]'
                    }`}
                  >
                    {customerStats.renewingSoon}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCustomerSubFilter('expired')}
                  className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
                >
                  <div className="text-xs font-medium text-emerald-950/70">Expired</div>
                  <div
                    className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
                      customerStats.expired > 0 ? 'text-red-700' : 'text-[#0B2E22]'
                    }`}
                  >
                    {customerStats.expired}
                  </div>
                </button>

                <div className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent px-4 py-3.5">
                  <div className="text-xs font-medium text-emerald-950/70">Subscription value</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0F5132] tabular-nums truncate">
                    {formatINR(customerStats.totalValue)}
                  </div>
                </div>
              </div>

              {/* Direct add paying customer bar */}
              <QuickAddCustomerRow
                phoneInputRef={customerPhoneInputRef}
                categorySuggestionsId={CATEGORY_DATALIST_ID}
                onAdd={handleCreateCustomer}
                onHighlightDuplicate={handleHighlightDuplicate}
              />

              {/* Sub-filters, search & sort toolbar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="inline-flex items-center gap-1 p-1 bg-white/95 border border-emerald-900/15 rounded-md overflow-x-auto max-w-full">
                  {subFilterTabs.map((tab) => {
                    const active = customerSubFilter === tab.value;
                    return (
                      <button
                        key={tab.value}
                        type="button"
                        onClick={() => setCustomerSubFilter(tab.value)}
                        className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap tabular-nums ${
                          active
                            ? 'bg-emerald-900 text-white'
                            : 'text-slate-700 hover:bg-emerald-900/5'
                        }`}
                      >
                        {tab.label} ({tab.count})
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-wrap">
                  <div className="relative sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Search phone, name, email..."
                      aria-label="Search customers"
                      className="w-full h-9 pl-9 pr-8 text-sm text-slate-900 bg-white border border-slate-200 rounded-md placeholder:text-slate-400 focus:outline-none focus:border-emerald-900"
                    />
                    {customerSearch && (
                      <button
                        type="button"
                        onClick={() => setCustomerSearch('')}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={customerCategoryFilter}
                      onChange={(e) => setCustomerCategoryFilter(e.target.value)}
                      aria-label="Filter customers by category"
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
                      value={customerSortBy}
                      onChange={(e) => setCustomerSortBy(e.target.value as CustomerSortOption)}
                      aria-label="Sort customers"
                      className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-900"
                    >
                      <option value="renewing_soon">Renewing soonest</option>
                      <option value="newest_delivered">Newest delivered</option>
                      <option value="highest_price">Highest price</option>
                    </select>

                    {hasActiveCustomerFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomerSubFilter('all');
                          setCustomerCategoryFilter('all');
                          setCustomerSearch('');
                        }}
                        className="h-9 px-2.5 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Customers subscription ledger */}
              <div className="bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
                {loadingData ? (
                  <div className="divide-y divide-slate-200">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-16 px-4 flex items-center gap-6">
                        <div className="h-4 w-40 bg-slate-100 rounded animate-pulse" />
                        <div className="h-4 w-24 bg-slate-100 rounded animate-pulse" />
                        <div className="h-4 w-28 bg-slate-100 rounded animate-pulse hidden md:block" />
                        <div className="h-4 flex-1 bg-slate-100 rounded animate-pulse hidden lg:block" />
                      </div>
                    ))}
                  </div>
                ) : visiblePayingCustomers.length === 0 ? (
                  <div className="px-6 py-16 text-center space-y-3">
                    <h2 className="text-base font-semibold text-slate-900">
                      {payingCustomers.length === 0
                        ? 'No paying customers yet'
                        : 'No matching customers'}
                    </h2>
                    <p className="text-sm text-slate-500 max-w-md mx-auto">
                      {payingCustomers.length === 0
                        ? 'When an Advance lead gets delivered, click Deliver on their row to enter their subscription price and period — they will move here automatically with a live countdown. Or add a customer directly above.'
                        : 'Try clearing your search or switching to another subscription filter.'}
                    </p>
                    <div className="pt-1 flex items-center justify-center gap-2">
                      {payingCustomers.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePage('leads');
                            setActiveFilter('advance');
                          }}
                          className="px-4 py-2 text-sm font-medium text-emerald-900 bg-white border border-emerald-900/30 hover:bg-emerald-900/5 rounded-md transition-colors"
                        >
                          View Advance leads
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomerSubFilter('all');
                            setCustomerCategoryFilter('all');
                            setCustomerSearch('');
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
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full border-collapse text-left">
                        <thead>
                          <tr className="border-b border-emerald-900/15 bg-[#0F5132]/[0.05] text-xs font-semibold text-emerald-950/75">
                            <th scope="col" className="py-2.5 pl-4 pr-3 whitespace-nowrap">
                              Customer
                            </th>
                            <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                              Category
                            </th>
                            <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                              Plan
                            </th>
                            <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                              Start date
                            </th>
                            <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                              Renewal date
                            </th>
                            <th scope="col" className="py-2.5 px-3 whitespace-nowrap">
                              Countdown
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
                          {visiblePayingCustomers.map((customer) => (
                            <PayingCustomerRow
                              key={customer.id}
                              customer={customer}
                              highlighted={highlightedPhone === customer.phone_e164}
                              categorySuggestionsId={CATEGORY_DATALIST_ID}
                              onUpdate={handleUpdateCustomer}
                              onDelete={handleDeleteCustomer}
                              onOpenNotes={(c) => setNotesCustomerId(c.id)}
                              onOpenWhatsApp={(c) => setWhatsAppCustomerId(c.id)}
                              onOpenEmail={(c) => setEmailCustomerId(c.id)}
                              onStartOrRenew={(c, mode) => setDeliverTarget({ customer: c, mode })}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="md:hidden">
                      {visiblePayingCustomers.map((customer) => (
                        <PayingCustomerCardMobile
                          key={customer.id}
                          customer={customer}
                          highlighted={highlightedPhone === customer.phone_e164}
                          categorySuggestionsId={CATEGORY_DATALIST_ID}
                          onUpdate={handleUpdateCustomer}
                          onDelete={handleDeleteCustomer}
                          onOpenNotes={(c) => setNotesCustomerId(c.id)}
                          onOpenWhatsApp={(c) => setWhatsAppCustomerId(c.id)}
                          onOpenEmail={(c) => setEmailCustomerId(c.id)}
                          onStartOrRenew={(c, mode) => setDeliverTarget({ customer: c, mode })}
                        />
                      ))}
                    </div>

                    <div className="px-4 py-2.5 border-t border-emerald-900/12 bg-[#0F5132]/[0.03] text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                      <span className="tabular-nums">
                        Showing {visiblePayingCustomers.length} of {payingCustomers.length}{' '}
                        {payingCustomers.length === 1 ? 'customer' : 'customers'}
                      </span>
                      <span className="hidden md:inline text-emerald-950/70">
                        Renewing soon highlights plans due within 7 days
                      </span>
                    </div>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Leads summary strip faded with brand forest green */}
              <div className="bg-emerald-900/15 border border-emerald-900/15 rounded-md overflow-hidden grid grid-cols-2 sm:grid-cols-4 gap-px">
                <button
                  type="button"
                  onClick={() => setActiveFilter('all')}
                  className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
                >
                  <div className="text-xs font-medium text-emerald-950/70">Total leads</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0B2E22] tabular-nums">
                    {counts.all}
                  </div>
                </button>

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

                <button
                  type="button"
                  onClick={() => setActiveFilter('advance')}
                  className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
                >
                  <div className="text-xs font-medium text-emerald-950/70">Advance collected</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0F5132] tabular-nums truncate">
                    {formatINR(totalAdvanceCollected)}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActivePage('customers')}
                  className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
                >
                  <div className="text-xs font-medium text-emerald-950/70">Customers</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0B2E22] tabular-nums">
                    {counts.customers}
                  </div>
                </button>
              </div>

              {/* Quick manual add lead row */}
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
                    aria-label="Search leads"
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
                    aria-label="Filter leads by category"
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
                    aria-label="Sort leads"
                    className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-900"
                  >
                    <option value="newest">Newest added</option>
                    <option value="oldest_call">Oldest last call</option>
                    <option value="next_followup">Next call</option>
                    <option value="highest_advance">Highest advance</option>
                  </select>

                  {hasActiveLeadFilters && (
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

              {/* Leads ledger */}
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
                ) : visibleLeads.length === 0 ? (
                  <div className="px-6 py-16 text-center space-y-3">
                    <h2 className="text-base font-semibold text-slate-900">
                      {leads.length === 0 ? 'No leads logged yet' : 'No matching leads'}
                    </h2>
                    <p className="text-sm text-slate-500 max-w-md mx-auto">
                      {leads.length === 0
                        ? 'Type a +91 phone number and category in the bar above to create your first lead. Once an Advance lead is ready, click Deliver to move them to Customers.'
                        : 'Try clearing your search or switching to another status or category filter.'}
                    </p>
                    <div className="pt-1">
                      {leads.length === 0 ? (
                        <button
                          type="button"
                          onClick={focusPrimaryQuickAdd}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                          Add first lead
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
                          {visibleLeads.map((customer) => (
                            <CustomerRow
                              key={customer.id}
                              customer={customer}
                              highlighted={highlightedPhone === customer.phone_e164}
                              categorySuggestionsId={CATEGORY_DATALIST_ID}
                              onUpdate={handleUpdateCustomer}
                              onDelete={handleDeleteCustomer}
                              onOpenNotes={(c) => setNotesCustomerId(c.id)}
                              onOpenWhatsApp={(c) => setWhatsAppCustomerId(c.id)}
                              onDeliver={(c) => setDeliverTarget({ customer: c, mode: 'deliver' })}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile stacked rows */}
                    <div className="md:hidden">
                      {visibleLeads.map((customer) => (
                        <CustomerCardMobile
                          key={customer.id}
                          customer={customer}
                          highlighted={highlightedPhone === customer.phone_e164}
                          categorySuggestionsId={CATEGORY_DATALIST_ID}
                          onUpdate={handleUpdateCustomer}
                          onDelete={handleDeleteCustomer}
                          onOpenNotes={(c) => setNotesCustomerId(c.id)}
                          onOpenWhatsApp={(c) => setWhatsAppCustomerId(c.id)}
                          onDeliver={(c) => setDeliverTarget({ customer: c, mode: 'deliver' })}
                        />
                      ))}
                    </div>

                    <div className="px-4 py-2.5 border-t border-emerald-900/12 bg-[#0F5132]/[0.03] text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                      <span className="tabular-nums">
                        Showing {visibleLeads.length} of {leads.length}{' '}
                        {leads.length === 1 ? 'lead' : 'leads'}
                      </span>
                      <span className="hidden md:inline text-emerald-950/70">
                        Set status to Advance + enter ₹ to unlock Deliver · Auto next call: New
                        1-3-7-14d · Interested 2-4-7-14d · Advance 3d · Hold 7-14d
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
          onOpenEmail={(c) => {
            if (c.status === 'confirmed') setEmailCustomerId(c.id);
          }}
          onDeliverOrRenew={(c, mode) => setDeliverTarget({ customer: c, mode })}
        />
      )}

      <WhatsAppModal
        customer={whatsAppCustomer}
        templates={templates}
        onClose={() => setWhatsAppCustomerId(null)}
        onLogOutreach={handleLogWhatsApp}
        onManageTemplates={() => {
          setTemplatesInitialTab('whatsapp');
          setActivePage('templates');
        }}
      />

      <EmailModal
        customer={emailCustomer}
        templates={emailTemplates}
        onClose={() => setEmailCustomerId(null)}
        onSaveEmail={handleSaveCustomerEmail}
        onLogEmail={handleLogEmail}
        onManageTemplates={() => {
          setTemplatesInitialTab('email');
          setActivePage('templates');
        }}
      />

      <DeliverModal
        customer={deliverTarget?.customer ?? null}
        mode={deliverTarget?.mode ?? 'deliver'}
        onClose={() => setDeliverTarget(null)}
        onConfirm={handleConfirmDeliverOrRenew}
      />

      <RestaurantEmailModal
        restaurant={
          emailRestaurantId
            ? restaurants.find((r) => r.user_id === emailRestaurantId) ?? null
            : null
        }
        onClose={() => setEmailRestaurantId(null)}
        onToast={showToast}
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
