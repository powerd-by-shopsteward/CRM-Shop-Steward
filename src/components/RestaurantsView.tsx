import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Mail, RefreshCw, Search, UtensilsCrossed, X } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  getTodayDateString,
  isValidCalendarDate,
  triggerTextDownload,
} from '../lib/format';
import {
  FREE_INVOICE_LIMIT,
  RESTAURANT_CRM_STAGES,
  RESTAURANT_STAGE_MAP,
  buildRestaurantsCsv,
  formatRelativeTime,
  getFollowUpState,
  getNormalizedPlan,
  getPlanDisplayLabel,
  getRestaurantExpiryInfo,
  isFollowUpDue,
  isNearFreeLimit,
  updateRestaurantCrm,
  type RestaurantCrmStage,
  type RestaurantQuickFilter,
  type RestaurantSortOption,
  type ShopStewardRestaurant,
} from '../lib/restaurantRepository';
import { RestaurantDetailDrawer } from './RestaurantDetailDrawer';

interface RestaurantsViewProps {
  rows: ShopStewardRestaurant[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  exportSignal?: number;
  onRefresh: () => void;
  onRestaurantUpdated: (updated: ShopStewardRestaurant) => void;
  onOpenEmail: (restaurant: ShopStewardRestaurant) => void;
  onToast: (message: string) => void;
  onOpenSupabaseSetup: () => void;
}

const QUICK_FILTERS: readonly { value: RestaurantQuickFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'expiring_7d', label: 'Expiring in 7d' },
  { value: 'near_free_limit', label: 'Near Free Limit' },
  { value: 'followup_due', label: 'Follow-up Due' },
];

export function RestaurantsView({
  rows,
  loading,
  refreshing,
  error,
  exportSignal = 0,
  onRefresh,
  onRestaurantUpdated,
  onOpenEmail,
  onToast,
  onOpenSupabaseSetup,
}: RestaurantsViewProps) {
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'ALL' | 'FREE' | 'MONTHLY' | 'YEARLY'>('ALL');
  const [stageFilter, setStageFilter] = useState<'ALL' | RestaurantCrmStage>('ALL');
  const [quickFilter, setQuickFilter] = useState<RestaurantQuickFilter>('all');
  const [sortBy, setSortBy] = useState<RestaurantSortOption>('recently_synced');

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [savingMap, setSavingMap] = useState<Record<string, boolean>>({});
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [dateDrafts, setDateDrafts] = useState<Record<string, string>>({});

  const today = getTodayDateString();

  // Keep draft dates aligned with loaded rows whenever remote/saved rows change.
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const r of rows) {
      next[r.user_id] = r.follow_up_date ?? '';
    }
    setDateDrafts(next);
  }, [rows]);

  const kpis = useMemo(() => {
    let activePaid = 0;
    let nearLimit = 0;
    let expiringSoon = 0;
    let followUpsDue = 0;

    for (const r of rows) {
      const expiry = getRestaurantExpiryInfo(r);
      if (expiry.isActivePaid) activePaid += 1;
      if (expiry.isExpiringSoon) expiringSoon += 1;
      if (isNearFreeLimit(r)) nearLimit += 1;
      if (isFollowUpDue(r, today)) followUpsDue += 1;
    }

    return {
      total: rows.length,
      activePaid,
      nearLimit,
      expiringSoon,
      followUpsDue,
    };
  }, [rows, today]);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = rows.filter((r) => {
      if (planFilter !== 'ALL' && getNormalizedPlan(r) !== planFilter) {
        return false;
      }
      if (stageFilter !== 'ALL' && r.crm_stage !== stageFilter) {
        return false;
      }
      if (quickFilter === 'active_paid' && !getRestaurantExpiryInfo(r).isActivePaid) {
        return false;
      }
      if (quickFilter === 'expiring_7d' && !getRestaurantExpiryInfo(r).isExpiringSoon) {
        return false;
      }
      if (quickFilter === 'near_free_limit' && !isNearFreeLimit(r)) {
        return false;
      }
      if (quickFilter === 'followup_due' && !isFollowUpDue(r, today)) {
        return false;
      }
      if (q) {
        const haystack = [
          r.restaurant_name ?? '',
          r.owner_name ?? '',
          r.email ?? '',
          r.gst_number ?? '',
          r.upi_id ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'recently_synced') {
        const ta = a.last_synced_at ? new Date(a.last_synced_at).getTime() : 0;
        const tb = b.last_synced_at ? new Date(b.last_synced_at).getTime() : 0;
        return tb - ta;
      }
      if (sortBy === 'newest_signup') {
        const ta = a.signed_up_at ? new Date(a.signed_up_at).getTime() : 0;
        const tb = b.signed_up_at ? new Date(b.signed_up_at).getTime() : 0;
        return tb - ta;
      }
      if (sortBy === 'most_invoices') {
        return b.total_invoices - a.total_invoices;
      }
      if (sortBy === 'expiring_soon') {
        const ea = getRestaurantExpiryInfo(a);
        const eb = getRestaurantExpiryInfo(b);
        const scoreA = ea.isPaid && ea.daysLeft !== null && !ea.isExpired ? ea.daysLeft : 999999;
        const scoreB = eb.isPaid && eb.daysLeft !== null && !eb.isExpired ? eb.daysLeft : 999999;
        if (scoreA !== scoreB) return scoreA - scoreB;
        return b.total_invoices - a.total_invoices;
      }
      const fa = a.follow_up_date ?? '9999-99-99';
      const fb = b.follow_up_date ?? '9999-99-99';
      return fa.localeCompare(fb);
    });

    return sorted;
  }, [rows, search, planFilter, stageFilter, quickFilter, sortBy, today]);

  const handleExport = useCallback(() => {
    const source = visibleRows.length > 0 ? visibleRows : rows;
    if (source.length === 0) {
      onToast('No restaurants to export yet');
      return;
    }
    const csv = buildRestaurantsCsv(source);
    triggerTextDownload(
      `shopsteward-restaurants-${today}.csv`,
      csv,
      'text/csv;charset=utf-8',
    );
    onToast(`Exported ${source.length} ${source.length === 1 ? 'restaurant' : 'restaurants'}`);
  }, [visibleRows, rows, today, onToast]);

  const prevExportSignalRef = useRef(exportSignal);
  useEffect(() => {
    if (exportSignal !== prevExportSignalRef.current) {
      prevExportSignalRef.current = exportSignal;
      if (exportSignal > 0) {
        handleExport();
      }
    }
  }, [exportSignal, handleExport]);

  const commitInlineUpdate = useCallback(
    async (
      row: ShopStewardRestaurant,
      patch: { crm_stage?: RestaurantCrmStage; follow_up_date?: string | null },
      successMessage: string,
    ) => {
      setInlineError(null);
      setSavingMap((prev) => ({ ...prev, [row.user_id]: true }));
      try {
        const updated = await updateRestaurantCrm(row.user_id, {
          crm_stage: patch.crm_stage ?? row.crm_stage,
          follow_up_date:
            patch.follow_up_date !== undefined ? patch.follow_up_date : row.follow_up_date,
          assigned_to: row.assigned_to,
          notes: row.notes,
        });
        onRestaurantUpdated(updated);
        onToast(successMessage);
      } catch (err) {
        setInlineError(err instanceof Error ? err.message : 'Could not update restaurant.');
        setDateDrafts((prev) => ({ ...prev, [row.user_id]: row.follow_up_date ?? '' }));
      } finally {
        setSavingMap((prev) => {
          const next = { ...prev };
          delete next[row.user_id];
          return next;
        });
      }
    },
    [onRestaurantUpdated, onToast],
  );

  const selectedRestaurant = useMemo(
    () => (selectedUserId ? rows.find((r) => r.user_id === selectedUserId) ?? null : null),
    [rows, selectedUserId],
  );

  function resetFilters() {
    setSearch('');
    setPlanFilter('ALL');
    setStageFilter('ALL');
    setQuickFilter('all');
  }

  const hasFilters =
    search.trim().length > 0 ||
    planFilter !== 'ALL' ||
    stageFilter !== 'ALL' ||
    quickFilter !== 'all';

  if (!isSupabaseConfigured) {
    return (
      <div className="bg-white/95 border border-emerald-900/15 rounded-md p-8 text-center space-y-3">
        <div className="w-10 h-10 rounded-full bg-emerald-900/10 text-emerald-900 inline-flex items-center justify-center mx-auto">
          <UtensilsCrossed className="w-5 h-5" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">
          Connect Supabase to view restaurants
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Shop Steward Restaurant reads live synced accounts directly from your{' '}
          <span className="font-medium text-slate-800">shop_steward_restaurants</span> table in
          Supabase.
        </p>
        <div className="pt-1">
          <button
            type="button"
            onClick={onOpenSupabaseSetup}
            className="px-4 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors"
          >
            Connect Supabase
          </button>
        </div>
      </div>
    );
  }

  const bannerError = error || inlineError;

  return (
    <>
      {/* KPI Summary Strip */}
      <div className="bg-emerald-900/15 border border-emerald-900/15 rounded-md overflow-hidden grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px">
        <button
          type="button"
          onClick={() => setQuickFilter('all')}
          className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
        >
          <div className="text-xs font-medium text-emerald-950/70">Total Restaurants</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0B2E22] tabular-nums">
            {kpis.total}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setQuickFilter(quickFilter === 'active_paid' ? 'all' : 'active_paid')}
          className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
        >
          <div className="text-xs font-medium text-emerald-950/70">Active Paid</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0F5132] tabular-nums">
            {kpis.activePaid}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setQuickFilter(quickFilter === 'near_free_limit' ? 'all' : 'near_free_limit')
          }
          className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
        >
          <div className="text-xs font-medium text-emerald-950/70">Near Free Limit</div>
          <div
            className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
              kpis.nearLimit > 0 ? 'text-amber-800' : 'text-[#0B2E22]'
            }`}
          >
            {kpis.nearLimit}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setQuickFilter(quickFilter === 'expiring_7d' ? 'all' : 'expiring_7d')}
          className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
        >
          <div className="text-xs font-medium text-emerald-950/70">Expiring Soon</div>
          <div
            className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
              kpis.expiringSoon > 0 ? 'text-amber-800' : 'text-[#0B2E22]'
            }`}
          >
            {kpis.expiringSoon}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setQuickFilter(quickFilter === 'followup_due' ? 'all' : 'followup_due')}
          className="col-span-2 sm:col-span-1 bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
        >
          <div className="text-xs font-medium text-emerald-950/70">Follow-ups Due</div>
          <div
            className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
              kpis.followUpsDue > 0 ? 'text-red-700' : 'text-[#0B2E22]'
            }`}
          >
            {kpis.followUpsDue}
          </div>
        </button>
      </div>

      {/* Error banner */}
      {bannerError && (
        <div
          role="alert"
          className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <span>{bannerError}</span>
          <div className="flex items-center gap-2 shrink-0">
            {inlineError && (
              <button
                type="button"
                onClick={() => setInlineError(null)}
                className="text-xs text-red-700 hover:underline"
              >
                Dismiss
              </button>
            )}
            {error && (
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-900 bg-white border border-red-300 hover:bg-red-100/50 rounded-md whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-white/95 border border-emerald-900/15 rounded-md overflow-x-auto max-w-full">
            {QUICK_FILTERS.map((qf) => {
              const active = quickFilter === qf.value;
              return (
                <button
                  key={qf.value}
                  type="button"
                  onClick={() => setQuickFilter(qf.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-900 text-white'
                      : 'text-slate-700 hover:bg-emerald-900/5'
                  }`}
                >
                  {qf.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading || refreshing}
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:border-emerald-900/50 hover:text-emerald-900 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              type="button"
              disabled={rows.length === 0}
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:border-emerald-900/50 hover:text-emerald-900 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[220px] sm:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search restaurant, owner, email, GST, UPI..."
              aria-label="Search restaurants"
              className="w-full h-9 pl-9 pr-8 text-sm text-slate-900 bg-white border border-slate-200 rounded-md placeholder:text-slate-400 focus:outline-none focus:border-emerald-900"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={planFilter}
            onChange={(e) =>
              setPlanFilter(e.target.value as 'ALL' | 'FREE' | 'MONTHLY' | 'YEARLY')
            }
            aria-label="Filter by plan"
            className="h-9 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-900"
          >
            <option value="ALL">All plans</option>
            <option value="FREE">FREE</option>
            <option value="MONTHLY">MONTHLY</option>
            <option value="YEARLY">YEARLY</option>
          </select>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as 'ALL' | RestaurantCrmStage)}
            aria-label="Filter by CRM stage"
            className="h-9 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-900"
          >
            <option value="ALL">All stages</option>
            {RESTAURANT_CRM_STAGES.map((st) => (
              <option key={st.value} value={st.value}>
                {st.label}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as RestaurantSortOption)}
            aria-label="Sort restaurants"
            className="h-9 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-emerald-900"
          >
            <option value="recently_synced">Recently Synced</option>
            <option value="newest_signup">Newest Signup</option>
            <option value="most_invoices">Most Invoices</option>
            <option value="expiring_soon">Expiring Soon</option>
            <option value="followup_date">Follow-up Date</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-9 px-2.5 text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Main List */}
      <div className="bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
        {loading ? (
          <div className="divide-y divide-emerald-900/10">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="px-4 py-3.5 flex items-center gap-4 animate-pulse">
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 w-44 bg-slate-200 rounded" />
                  <div className="h-3 w-64 bg-slate-100 rounded" />
                </div>
                <div className="h-6 w-24 bg-slate-100 rounded hidden sm:block" />
                <div className="h-6 w-20 bg-slate-100 rounded hidden md:block" />
                <div className="h-4 w-16 bg-slate-100 rounded hidden lg:block" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">No restaurants synced yet</p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Once accounts sync into <span className="font-medium">shop_steward_restaurants</span>,
              they will appear here automatically.
            </p>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">No matching restaurants</p>
            <p className="text-xs text-slate-500">Try clearing your search or filter options.</p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-3 py-1.5 text-xs font-medium text-emerald-900 border border-emerald-900/30 bg-[#0F5132]/[0.04] hover:bg-[#0F5132]/[0.08] rounded-md"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-emerald-900/15 bg-[#0F5132]/[0.05] text-xs font-medium text-emerald-950/75">
                    <th className="py-2.5 pl-4 pr-3">Restaurant &amp; Owner</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Plan &amp; Status</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Invoices</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">CRM Stage</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Follow-up Date</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Assigned To</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Last Synced</th>
                    <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => {
                    const plan = getNormalizedPlan(row);
                    const planLabel = getPlanDisplayLabel(row);
                    const expiry = getRestaurantExpiryInfo(row);
                    const stageMeta = RESTAURANT_STAGE_MAP[row.crm_stage];
                    const dateDraft =
                      dateDrafts[row.user_id] !== undefined
                        ? dateDrafts[row.user_id]
                        : row.follow_up_date ?? '';
                    const followState = getFollowUpState(row.follow_up_date, today);
                    const freePct = Math.min(
                      100,
                      Math.round((row.free_invoices_used / FREE_INVOICE_LIMIT) * 100),
                    );
                    const isSelected = selectedUserId === row.user_id;
                    const isSaving = Boolean(savingMap[row.user_id]);

                    const planBadgeClass =
                      expiry.tone === 'emerald'
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                        : expiry.tone === 'amber'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : expiry.tone === 'red'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200';

                    return (
                      <tr
                        key={row.user_id}
                        tabIndex={0}
                        onClick={() => setSelectedUserId(row.user_id)}
                        onKeyDown={(e) => {
                          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            setSelectedUserId(row.user_id);
                          }
                        }}
                        className={`group border-b border-emerald-900/10 last:border-b-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-emerald-900 ${
                          isSelected ? 'bg-[#0F5132]/[0.07]' : 'hover:bg-emerald-900/[0.03]'
                        } ${isSaving ? 'opacity-75' : ''}`}
                      >
                        <td className="py-3 pl-4 pr-3 align-top min-w-[210px]">
                          <div className="text-sm font-semibold text-slate-900 truncate max-w-[240px]">
                            {row.restaurant_name ?? '—'}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-600 truncate max-w-[240px]">
                            {row.owner_name ?? '—'}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[240px]">
                            {row.email ?? '—'}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded tabular-nums ${planBadgeClass}`}
                          >
                            {planLabel}
                          </span>
                          <div
                            className={`mt-1 text-xs tabular-nums ${
                              expiry.tone === 'red'
                                ? 'text-red-700 font-medium'
                                : expiry.tone === 'amber'
                                  ? 'text-amber-800 font-medium'
                                  : expiry.tone === 'emerald'
                                    ? 'text-emerald-900'
                                    : 'text-slate-500'
                            }`}
                          >
                            {expiry.isPaid
                              ? expiry.statusLabel
                              : row.subscription_status === 'EXPIRED'
                                ? 'Expired'
                                : `${row.free_invoices_used}/${FREE_INVOICE_LIMIT} free`}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap min-w-[120px]">
                          <div className="text-sm font-semibold text-slate-900 tabular-nums">
                            {row.total_invoices.toLocaleString('en-IN')}
                          </div>
                          {plan === 'FREE' && (
                            <div className="mt-1 w-24">
                              <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    row.free_invoices_used >= 25
                                      ? 'bg-amber-600'
                                      : 'bg-emerald-800'
                                  }`}
                                  style={{ width: `${freePct}%` }}
                                />
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                                {row.free_invoices_used} / {FREE_INVOICE_LIMIT} used
                              </div>
                            </div>
                          )}
                        </td>

                        {/* Inline CRM Stage select */}
                        <td
                          className="py-2.5 px-3 align-top whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            value={row.crm_stage}
                            disabled={isSaving}
                            onChange={(e) => {
                              const nextStage = e.target.value as RestaurantCrmStage;
                              if (nextStage === row.crm_stage) return;
                              void commitInlineUpdate(
                                row,
                                { crm_stage: nextStage },
                                `Stage set to ${RESTAURANT_STAGE_MAP[nextStage].label}`,
                              );
                            }}
                            aria-label={`CRM stage for ${row.restaurant_name ?? row.email ?? 'restaurant'}`}
                            className={`h-8 px-2 text-xs font-medium border rounded cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-900/20 ${stageMeta.badgeClass}`}
                          >
                            {RESTAURANT_CRM_STAGES.map((st) => (
                              <option
                                key={st.value}
                                value={st.value}
                                className="bg-white text-slate-900 font-normal"
                              >
                                {st.label}
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* Inline Follow-up Date picker */}
                        <td
                          className="py-2.5 px-3 align-top whitespace-nowrap min-w-[162px]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1">
                            <input
                              type="date"
                              min="1970-01-01"
                              max="2100-12-31"
                              disabled={isSaving}
                              value={dateDraft}
                              onChange={(e) => {
                                const next = e.target.value;
                                setDateDrafts((prev) => ({ ...prev, [row.user_id]: next }));
                                if (next === '') {
                                  if (row.follow_up_date !== null) {
                                    void commitInlineUpdate(
                                      row,
                                      { follow_up_date: null },
                                      'Follow-up date cleared',
                                    );
                                  }
                                  return;
                                }
                                if (isValidCalendarDate(next) && next !== row.follow_up_date) {
                                  void commitInlineUpdate(
                                    row,
                                    { follow_up_date: next },
                                    'Follow-up date updated',
                                  );
                                }
                              }}
                              onBlur={() => {
                                if (dateDraft && !isValidCalendarDate(dateDraft)) {
                                  setDateDrafts((prev) => ({
                                    ...prev,
                                    [row.user_id]: row.follow_up_date ?? '',
                                  }));
                                }
                              }}
                              aria-label={`Follow-up date for ${row.restaurant_name ?? row.email ?? 'restaurant'}`}
                              className={`h-8 w-[134px] px-2 text-xs bg-transparent border border-slate-200/80 hover:border-emerald-900/50 focus:border-emerald-900 focus:bg-white rounded tabular-nums cursor-pointer focus:outline-none ${
                                followState === 'overdue'
                                  ? 'text-red-700 font-semibold border-red-200 bg-red-50/40'
                                  : followState === 'today'
                                    ? 'text-amber-800 font-semibold border-amber-200 bg-amber-50/40'
                                    : dateDraft
                                      ? 'text-slate-800'
                                      : 'text-slate-400'
                              }`}
                            />
                            {row.follow_up_date && (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => {
                                  setDateDrafts((prev) => ({ ...prev, [row.user_id]: '' }));
                                  void commitInlineUpdate(
                                    row,
                                    { follow_up_date: null },
                                    'Follow-up date cleared',
                                  );
                                }}
                                title="Clear follow-up date"
                                aria-label="Clear follow-up date"
                                className="p-1 text-slate-400 hover:text-slate-700 rounded opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          {(followState === 'overdue' || followState === 'today') && (
                            <span
                              className={`block mt-0.5 text-[11px] font-medium ${
                                followState === 'overdue' ? 'text-red-600' : 'text-amber-700'
                              }`}
                            >
                              {followState === 'overdue' ? 'Overdue' : 'Today'}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <span
                            className={`text-xs ${
                              row.assigned_to ? 'text-slate-800' : 'text-slate-400'
                            }`}
                          >
                            {row.assigned_to || '—'}
                          </span>
                        </td>

                        <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                          <span className="text-xs text-slate-600 tabular-nums">
                            {formatRelativeTime(row.last_synced_at)}
                          </span>
                        </td>

                        <td
                          className="py-2.5 pl-2 pr-4 align-top text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onOpenEmail(row)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 border border-slate-200 bg-white hover:border-emerald-900 hover:text-emerald-900 hover:bg-emerald-900/5 rounded-md transition-colors whitespace-nowrap"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            Mail
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked cards */}
            <div className="md:hidden divide-y divide-emerald-900/10">
              {visibleRows.map((row) => {
                const plan = getNormalizedPlan(row);
                const planLabel = getPlanDisplayLabel(row);
                const expiry = getRestaurantExpiryInfo(row);
                const stageMeta = RESTAURANT_STAGE_MAP[row.crm_stage];
                const dateDraft =
                  dateDrafts[row.user_id] !== undefined
                    ? dateDrafts[row.user_id]
                    : row.follow_up_date ?? '';
                const followState = getFollowUpState(row.follow_up_date, today);
                const freePct = Math.min(
                  100,
                  Math.round((row.free_invoices_used / FREE_INVOICE_LIMIT) * 100),
                );
                const isSaving = Boolean(savingMap[row.user_id]);

                const planBadgeClass =
                  expiry.tone === 'emerald'
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    : expiry.tone === 'amber'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : expiry.tone === 'red'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200';

                return (
                  <div
                    key={row.user_id}
                    onClick={() => setSelectedUserId(row.user_id)}
                    className={`p-4 text-left bg-white hover:bg-emerald-900/[0.02] space-y-3 cursor-pointer ${
                      isSaving ? 'opacity-75' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {row.restaurant_name ?? '—'}
                        </div>
                        <div className="text-xs text-slate-600 truncate">
                          {row.owner_name ?? '—'}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {row.email ?? '—'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenEmail(row);
                        }}
                        className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-md shrink-0"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Mail
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded tabular-nums ${planBadgeClass}`}
                      >
                        {planLabel}
                      </span>
                      <span
                        className={`tabular-nums ${
                          expiry.tone === 'red'
                            ? 'text-red-700 font-medium'
                            : expiry.tone === 'amber'
                              ? 'text-amber-800 font-medium'
                              : expiry.tone === 'emerald'
                                ? 'text-emerald-900'
                                : 'text-slate-500'
                        }`}
                      >
                        {expiry.isPaid
                          ? expiry.statusLabel
                          : `${row.free_invoices_used}/${FREE_INVOICE_LIMIT} free`}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-700 tabular-nums">
                        {row.total_invoices.toLocaleString('en-IN')} inv
                      </span>
                    </div>

                    {plan === 'FREE' && (
                      <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            row.free_invoices_used >= 25 ? 'bg-amber-600' : 'bg-emerald-800'
                          }`}
                          style={{ width: `${freePct}%` }}
                        />
                      </div>
                    )}

                    <div
                      className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-900/10"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Stage</label>
                        <select
                          value={row.crm_stage}
                          disabled={isSaving}
                          onChange={(e) => {
                            const nextStage = e.target.value as RestaurantCrmStage;
                            if (nextStage === row.crm_stage) return;
                            void commitInlineUpdate(
                              row,
                              { crm_stage: nextStage },
                              `Stage set to ${RESTAURANT_STAGE_MAP[nextStage].label}`,
                            );
                          }}
                          className={`w-full h-9 px-2 text-xs font-medium border rounded-md focus:outline-none ${stageMeta.badgeClass}`}
                        >
                          {RESTAURANT_CRM_STAGES.map((st) => (
                            <option
                              key={st.value}
                              value={st.value}
                              className="bg-white text-slate-900 font-normal"
                            >
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Follow-up</label>
                        <input
                          type="date"
                          min="1970-01-01"
                          max="2100-12-31"
                          disabled={isSaving}
                          value={dateDraft}
                          onChange={(e) => {
                            const next = e.target.value;
                            setDateDrafts((prev) => ({ ...prev, [row.user_id]: next }));
                            if (next === '') {
                              if (row.follow_up_date !== null) {
                                void commitInlineUpdate(
                                  row,
                                  { follow_up_date: null },
                                  'Follow-up date cleared',
                                );
                              }
                              return;
                            }
                            if (isValidCalendarDate(next) && next !== row.follow_up_date) {
                              void commitInlineUpdate(
                                row,
                                { follow_up_date: next },
                                'Follow-up date updated',
                              );
                            }
                          }}
                          className={`w-full h-9 px-2 text-xs border rounded-md tabular-nums focus:outline-none focus:border-emerald-900 ${
                            followState === 'overdue'
                              ? 'border-red-200 bg-red-50/40 text-red-700 font-semibold'
                              : followState === 'today'
                                ? 'border-amber-200 bg-amber-50/40 text-amber-800 font-semibold'
                                : 'border-slate-200 bg-slate-50 text-slate-900'
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Footer count bar */}
        <div className="px-4 py-2.5 border-t border-emerald-900/10 bg-[#0F5132]/[0.03] text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2 tabular-nums">
          <span>
            Showing {visibleRows.length} of {rows.length}{' '}
            {rows.length === 1 ? 'restaurant' : 'restaurants'}
          </span>
          <span className="text-slate-500">Billing fields sync automatically</span>
        </div>
      </div>

      <RestaurantDetailDrawer
        restaurant={selectedRestaurant}
        onClose={() => setSelectedUserId(null)}
        onSaved={onRestaurantUpdated}
        onOpenEmail={onOpenEmail}
        onToast={onToast}
      />
    </>
  );
}
