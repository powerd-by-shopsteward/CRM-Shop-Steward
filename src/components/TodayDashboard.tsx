import { useMemo } from 'react';
import {
  ArrowRight,
  Mail,
  MessageCircle,
  MessageSquare,
  PackageCheck,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { LEAD_STATUSES, type Customer, type LeadStatus } from '../types/crm';
import {
  formatCalendarDate,
  formatINR,
  formatNextCallDisplay,
  formatShortDateTime,
  getSubscriptionStatus,
  getTodayDateString,
  isCustomerDueToday,
} from '../lib/format';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  FREE_INVOICE_LIMIT,
  RESTAURANT_MONTHLY_PRICE,
  RESTAURANT_YEARLY_PRICE,
  formatRelativeTime,
  getFollowUpState,
  getNormalizedPlan,
  getPlanDisplayLabel,
  getRestaurantExpiryInfo,
  getRestaurantsMrr,
  isNearFreeLimit,
  isRestaurantUrgent,
  type ShopStewardRestaurant,
} from '../lib/restaurantRepository';

interface TodayDashboardProps {
  leads: Customer[];
  payingCustomers: Customer[];
  restaurants: ShopStewardRestaurant[];
  restaurantsLoading: boolean;
  restaurantsError: string | null;
  onRetryRestaurants: () => void;
  onNavigateLeadsDue: () => void;
  onNavigateLeadStatus: (status: LeadStatus | 'all') => void;
  onNavigateCustomers: (filter: 'all' | 'renewing_soon' | 'expired') => void;
  onNavigateRestaurants: () => void;
  onAddLead: () => void;
  onOpenNotes: (customer: Customer) => void;
  onOpenWhatsApp: (customer: Customer) => void;
  onOpenCustomerEmail: (customer: Customer) => void;
  onRenewCustomer: (customer: Customer) => void;
  onDeliverLead: (customer: Customer) => void;
  onOpenRestaurantEmail: (restaurant: ShopStewardRestaurant) => void;
  onOpenSupabaseSetup: () => void;
}

const STAGE_BAR_COLOR: Record<LeadStatus, string> = {
  new: 'bg-slate-400',
  interested: 'bg-sky-600',
  hold: 'bg-amber-500',
  advance: 'bg-emerald-800',
  not_interested: 'bg-red-400',
};

export function TodayDashboard({
  leads,
  payingCustomers,
  restaurants,
  restaurantsLoading,
  restaurantsError,
  onRetryRestaurants,
  onNavigateLeadsDue,
  onNavigateLeadStatus,
  onNavigateCustomers,
  onNavigateRestaurants,
  onAddLead,
  onOpenNotes,
  onOpenWhatsApp,
  onOpenCustomerEmail,
  onRenewCustomer,
  onDeliverLead,
  onOpenRestaurantEmail,
  onOpenSupabaseSetup,
}: TodayDashboardProps) {
  const today = getTodayDateString();

  const summary = useMemo(() => {
    // Leads breakdown + due queue + ready-to-deliver advances
    const stageCounts: Record<LeadStatus, number> = {
      new: 0,
      interested: 0,
      hold: 0,
      advance: 0,
      not_interested: 0,
    };
    let pendingAdvanceTotal = 0;
    const deliverableLeads: Customer[] = [];

    for (const lead of leads) {
      const st = lead.status as LeadStatus;
      stageCounts[st] += 1;
      if (lead.status === 'advance' && lead.advance_amount > 0) {
        pendingAdvanceTotal += lead.advance_amount;
        deliverableLeads.push(lead);
      }
    }

    const totalAdvanceAll = [...leads, ...payingCustomers].reduce((sum, c) => {
      if ((c.status === 'advance' || c.status === 'confirmed') && c.advance_amount > 0) {
        return sum + c.advance_amount;
      }
      return sum;
    }, 0);

    const dueLeads = leads
      .filter((c) => isCustomerDueToday(c))
      .sort((a, b) => (a.next_followup_at ?? '').localeCompare(b.next_followup_at ?? ''));

    let overdueLeads = 0;
    let todayLeads = 0;
    for (const l of dueLeads) {
      if (l.next_followup_at && l.next_followup_at < today) overdueLeads += 1;
      else todayLeads += 1;
    }

    // Customers plan value, MRR, active overview, & renewals
    let customersPlanValue = 0;
    let customersMrr = 0;
    let customersRenewing7d = 0;
    let customersExpired = 0;
    const customerAlerts: {
      customer: Customer;
      state: 'expired' | 'renewing_soon';
      primary: string;
      hint: string | null;
    }[] = [];

    const activeCustomersOverview = payingCustomers
      .map((c) => ({ customer: c, sub: getSubscriptionStatus(c) }))
      .sort((a, b) => {
        const ra = a.customer.subscription_renews_at ?? '9999-99-99';
        const rb = b.customer.subscription_renews_at ?? '9999-99-99';
        return ra.localeCompare(rb);
      });

    for (const { customer: c, sub } of activeCustomersOverview) {
      if (c.subscription_price > 0) {
        customersPlanValue += c.subscription_price;
      }
      if (
        (sub.state === 'active' || sub.state === 'renewing_soon') &&
        c.subscription_price > 0 &&
        c.subscription_days > 0
      ) {
        customersMrr += (c.subscription_price * 30) / c.subscription_days;
      }
      if (sub.state === 'renewing_soon') {
        customersRenewing7d += 1;
        customerAlerts.push({
          customer: c,
          state: 'renewing_soon',
          primary: sub.primary,
          hint: sub.hint,
        });
      } else if (sub.state === 'expired') {
        customersExpired += 1;
        customerAlerts.push({
          customer: c,
          state: 'expired',
          primary: sub.primary,
          hint: sub.hint,
        });
      }
    }

    // Restaurants plan value, MRR, summary split, & urgent list
    const restaurantsMrr = getRestaurantsMrr(restaurants);
    let restaurantsPlanValue = 0;
    let restaurantsFreeCount = 0;
    let restaurantsMonthlyCount = 0;
    let restaurantsYearlyCount = 0;
    let restaurantsTotalInvoices = 0;
    let restaurantsExpiring7d = 0;
    let restaurantsExpired = 0;
    let restaurantsNearLimit = 0;
    let overdueRestaurants = 0;
    let todayRestaurants = 0;
    const urgentRestaurants: ShopStewardRestaurant[] = [];

    for (const r of restaurants) {
      const plan = getNormalizedPlan(r);
      const expiry = getRestaurantExpiryInfo(r);
      const followState = getFollowUpState(r.follow_up_date, today);

      restaurantsTotalInvoices += r.total_invoices;
      if (plan === 'FREE') restaurantsFreeCount += 1;
      else if (plan === 'MONTHLY') restaurantsMonthlyCount += 1;
      else if (plan === 'YEARLY') restaurantsYearlyCount += 1;

      if (expiry.isActivePaid) {
        if (plan === 'MONTHLY') restaurantsPlanValue += RESTAURANT_MONTHLY_PRICE;
        else if (plan === 'YEARLY') restaurantsPlanValue += RESTAURANT_YEARLY_PRICE;
      }

      if (expiry.isExpiringSoon) restaurantsExpiring7d += 1;
      if (expiry.isExpired) restaurantsExpired += 1;
      if (isNearFreeLimit(r)) restaurantsNearLimit += 1;
      if (followState === 'overdue') overdueRestaurants += 1;
      else if (followState === 'today') todayRestaurants += 1;
      if (isRestaurantUrgent(r, today)) urgentRestaurants.push(r);
    }

    urgentRestaurants.sort((a, b) => {
      const ea = getRestaurantExpiryInfo(a);
      const eb = getRestaurantExpiryInfo(b);
      const score = (r: ShopStewardRestaurant, e: typeof ea) => {
        if (e.isExpired) return 0;
        if (getFollowUpState(r.follow_up_date, today) === 'overdue') return 1;
        if (e.isExpiringSoon) return 2;
        if (isNearFreeLimit(r)) return 3;
        return 4;
      };
      return score(a, ea) - score(b, eb);
    });

    const recentRestaurants = [...restaurants].sort((a, b) => {
      const ta = a.last_synced_at ? new Date(a.last_synced_at).getTime() : 0;
      const tb = b.last_synced_at ? new Date(b.last_synced_at).getTime() : 0;
      return tb - ta;
    });

    // Recent notes across leads & customers
    const recentNotes = [...leads, ...payingCustomers]
      .filter((c) => Boolean(c.latest_note && c.latest_note_at))
      .sort((a, b) => (b.latest_note_at ?? '').localeCompare(a.latest_note_at ?? ''))
      .slice(0, 5);

    return {
      stageCounts,
      pendingAdvanceTotal,
      totalAdvanceAll,
      deliverableLeads,
      dueLeads,
      overdueLeads,
      todayLeads,
      customersPlanValue,
      customersMrr,
      customersRenewing7d,
      customersExpired,
      customerAlerts,
      activeCustomersOverview,
      restaurantsPlanValue,
      restaurantsMrr,
      restaurantsFreeCount,
      restaurantsMonthlyCount,
      restaurantsYearlyCount,
      restaurantsTotalInvoices,
      restaurantsExpiring7d,
      restaurantsExpired,
      restaurantsNearLimit,
      overdueRestaurants,
      todayRestaurants,
      urgentRestaurants,
      recentRestaurants,
      recentNotes,
      totalPlanValue: customersPlanValue + restaurantsPlanValue,
      combinedMrr: customersMrr + restaurantsMrr,
      totalRenewing7d: customersRenewing7d + restaurantsExpiring7d,
      totalExpired: customersExpired + restaurantsExpired,
      totalOverdueFollowUps: overdueLeads + overdueRestaurants,
      totalTodayFollowUps: todayLeads + todayRestaurants,
    };
  }, [leads, payingCustomers, restaurants, today]);

  const paidRestaurantsCount = summary.restaurantsMonthlyCount + summary.restaurantsYearlyCount;

  return (
    <div className="space-y-5">
      {/* KPI strip: Total Plan Value + MRR, 7-day renewals, Overdue follow-ups, Near free limit */}
      <div className="bg-emerald-900/15 border border-emerald-900/15 rounded-md overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px">
        <div className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent px-4 py-3.5">
          <div className="text-xs font-medium text-emerald-950/70">Total plan value</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight text-[#0F5132] tabular-nums truncate">
            {formatINR(summary.totalPlanValue)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums truncate">
            Est. MRR {formatINR(Math.round(summary.combinedMrr))}/mo · Cust{' '}
            {formatINR(Math.round(summary.customersMrr))} · Rest{' '}
            {formatINR(Math.round(summary.restaurantsMrr))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateCustomers('renewing_soon')}
          className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
        >
          <div className="text-xs font-medium text-emerald-950/70">7-day renewals</div>
          <div
            className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
              summary.totalRenewing7d > 0 ? 'text-amber-800' : 'text-[#0B2E22]'
            }`}
          >
            {summary.totalRenewing7d}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {summary.totalExpired > 0
              ? `${summary.totalExpired} expired across plans`
              : `${summary.customersRenewing7d} customers · ${summary.restaurantsExpiring7d} restaurants`}
          </div>
        </button>

        <button
          type="button"
          onClick={onNavigateLeadsDue}
          className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
        >
          <div className="text-xs font-medium text-emerald-950/70">Overdue follow-ups</div>
          <div
            className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
              summary.totalOverdueFollowUps > 0 ? 'text-red-700' : 'text-[#0B2E22]'
            }`}
          >
            {summary.totalOverdueFollowUps}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {summary.totalTodayFollowUps} due today
          </div>
        </button>

        <button
          type="button"
          onClick={onNavigateRestaurants}
          className="bg-white/95 bg-gradient-to-br from-[#0F5132]/[0.11] via-[#0F5132]/[0.04] to-transparent hover:from-[#0F5132]/[0.16] px-4 py-3.5 text-left transition-colors"
        >
          <div className="text-xs font-medium text-emerald-950/70">Near free limit</div>
          <div
            className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
              summary.restaurantsNearLimit > 0 ? 'text-amber-800' : 'text-[#0B2E22]'
            }`}
          >
            {summary.restaurantsNearLimit}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {isSupabaseConfigured
              ? `of ${restaurants.length} ${restaurants.length === 1 ? 'restaurant' : 'restaurants'}`
              : 'Supabase not connected'}
          </div>
        </button>
      </div>

      {/* #1 Lead Pipeline Breakdown */}
      <section className="bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-emerald-900/12 bg-[#0F5132]/[0.05] flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0B2E22]">Lead pipeline</h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {leads.length} active {leads.length === 1 ? 'lead' : 'leads'} · Advance collected{' '}
              <span className="font-medium text-slate-800">{formatINR(summary.totalAdvanceAll)}</span>
              {summary.pendingAdvanceTotal > 0
                ? ` (${formatINR(summary.pendingAdvanceTotal)} pending delivery)`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateLeadStatus('all')}
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap shrink-0"
          >
            All leads
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Proportional pipeline bar */}
          {leads.length > 0 && (
            <div
              className="h-2 w-full rounded-full overflow-hidden flex bg-slate-100"
              aria-hidden="true"
            >
              {LEAD_STATUSES.map((st) => {
                const count = summary.stageCounts[st.value as LeadStatus];
                if (count === 0) return null;
                const widthPct = (count / leads.length) * 100;
                return (
                  <div
                    key={st.value}
                    className={`h-full transition-all ${STAGE_BAR_COLOR[st.value as LeadStatus]}`}
                    style={{ width: `${widthPct}%` }}
                  />
                );
              })}
            </div>
          )}

          {/* Stage count tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {LEAD_STATUSES.map((st) => {
              const statusKey = st.value as LeadStatus;
              const count = summary.stageCounts[statusKey];
              const pct = leads.length > 0 ? Math.round((count / leads.length) * 100) : 0;
              return (
                <button
                  key={st.value}
                  type="button"
                  onClick={() => onNavigateLeadStatus(statusKey)}
                  className="px-3 py-2.5 text-left bg-slate-50/70 hover:bg-emerald-900/[0.05] border border-slate-200 hover:border-emerald-900/30 rounded-md transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-600 truncate">{st.label}</span>
                    <span className={`w-2 h-2 rounded-full shrink-0 ${STAGE_BAR_COLOR[statusKey]}`} />
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="text-xl font-semibold text-slate-900 tabular-nums">
                      {count}
                    </span>
                    <span className="text-[11px] text-slate-500 tabular-nums">{pct}%</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Ready-to-deliver Advance leads */}
          {summary.deliverableLeads.length > 0 && (
            <div className="pt-3 border-t border-emerald-900/10 space-y-2">
              <div className="text-xs font-medium text-emerald-950/75">
                Ready to deliver (advance paid)
              </div>
              <div className="divide-y divide-slate-200/80 border border-emerald-900/15 rounded-md bg-white overflow-hidden">
                {summary.deliverableLeads.slice(0, 4).map((lead) => (
                  <div
                    key={lead.id}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenNotes(lead)}
                      className="min-w-0 text-left flex-1"
                    >
                      <span className="text-sm font-medium text-slate-900 tabular-nums">
                        {lead.phone_display}
                      </span>
                      <span className="text-xs text-slate-500 ml-2">
                        {lead.name || 'No name'}
                        {lead.category ? ` · ${lead.category}` : ''}
                      </span>
                    </button>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-xs font-semibold text-emerald-900 tabular-nums">
                        Advance {formatINR(lead.advance_amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeliverLead(lead)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap"
                      >
                        <PackageCheck className="w-3.5 h-3.5" />
                        Deliver
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Urgent Action Queues */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
        {/* Leads due today & overdue */}
        <section className="bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-emerald-900/12 bg-[#0F5132]/[0.05] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0B2E22]">Leads to call</h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {summary.overdueLeads} overdue · {summary.todayLeads} today
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateLeadsDue}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap shrink-0"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {summary.dueLeads.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-slate-500">
              No lead follow-ups due today.
            </div>
          ) : (
            <ul className="divide-y divide-emerald-900/10">
              {summary.dueLeads.slice(0, 6).map((lead) => {
                const nextMeta = formatNextCallDisplay(lead.next_followup_at);
                return (
                  <li
                    key={lead.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-emerald-900/[0.02]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenNotes(lead)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="text-sm font-medium text-slate-900 tabular-nums truncate">
                        {lead.phone_display}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {lead.name || 'No name'}
                        {lead.category ? ` · ${lead.category}` : ''}
                      </div>
                      <div
                        className={`mt-0.5 text-[11px] font-medium tabular-nums ${
                          nextMeta.state === 'overdue' ? 'text-red-700' : 'text-amber-800'
                        }`}
                      >
                        {nextMeta.state === 'overdue' ? nextMeta.hint : 'Due today'}
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenWhatsApp(lead)}
                        title="Send WhatsApp"
                        aria-label={`WhatsApp ${lead.phone_display}`}
                        className="p-2 text-emerald-900 bg-white border border-slate-200 hover:border-emerald-900 rounded-md transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenNotes(lead)}
                        title="Open notes"
                        aria-label={`Notes for ${lead.phone_display}`}
                        className="p-2 text-slate-700 bg-white border border-slate-200 hover:border-emerald-900 rounded-md transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Customer renewals */}
        <section className="bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-emerald-900/12 bg-[#0F5132]/[0.05] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0B2E22]">Customer renewals</h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {summary.customersExpired} expired · {summary.customersRenewing7d} in 7 days
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigateCustomers(
                  summary.customersExpired > 0
                    ? 'expired'
                    : summary.customersRenewing7d > 0
                      ? 'renewing_soon'
                      : 'all',
                )
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap shrink-0"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {summary.customerAlerts.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-slate-500">
              No expired or upcoming customer renewals this week.
            </div>
          ) : (
            <ul className="divide-y divide-emerald-900/10">
              {summary.customerAlerts.slice(0, 6).map(({ customer, state, primary, hint }) => (
                <li
                  key={customer.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-emerald-900/[0.02]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenNotes(customer)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="text-sm font-medium text-slate-900 tabular-nums truncate">
                      {customer.phone_display}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {customer.name || customer.category || 'Customer'}
                      {customer.subscription_price > 0
                        ? ` · ${formatINR(customer.subscription_price)}`
                        : ''}
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] font-medium tabular-nums ${
                        state === 'expired' ? 'text-red-700' : 'text-amber-800'
                      }`}
                    >
                      {primary}
                      {hint ? ` · ${hint}` : ''}
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRenewCustomer(customer)}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap"
                    >
                      Renew
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCustomerEmail(customer)}
                      title="Send email"
                      aria-label={`Email ${customer.phone_display}`}
                      className="p-2 text-slate-700 bg-white border border-slate-200 hover:border-emerald-900 hover:text-emerald-900 rounded-md transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Restaurant alerts */}
        <section className="bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-emerald-900/12 bg-[#0F5132]/[0.05] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0B2E22]">Restaurant alerts</h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {summary.urgentRestaurants.length} needing attention
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateRestaurants}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap shrink-0"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!isSupabaseConfigured ? (
            <div className="px-4 py-5 text-center space-y-2">
              <p className="text-xs text-slate-500">
                Connect Supabase to see live restaurant alerts.
              </p>
              <button
                type="button"
                onClick={onOpenSupabaseSetup}
                className="px-3 py-1.5 text-xs font-medium text-emerald-900 border border-emerald-900/30 bg-[#0F5132]/[0.04] hover:bg-[#0F5132]/[0.08] rounded-md"
              >
                Connect Supabase
              </button>
            </div>
          ) : restaurantsLoading ? (
            <div className="p-4 space-y-2.5 animate-pulse">
              <div className="h-3.5 w-36 bg-slate-200 rounded" />
              <div className="h-3 w-48 bg-slate-100 rounded" />
            </div>
          ) : restaurantsError ? (
            <div className="px-4 py-5 text-center space-y-2">
              <p className="text-xs text-red-700">{restaurantsError}</p>
              <button
                type="button"
                onClick={onRetryRestaurants}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-800 border border-red-300 bg-white rounded-md"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            </div>
          ) : summary.urgentRestaurants.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-slate-500">
              All restaurant accounts look healthy right now.
            </div>
          ) : (
            <ul className="divide-y divide-emerald-900/10">
              {summary.urgentRestaurants.slice(0, 6).map((row) => {
                const expiry = getRestaurantExpiryInfo(row);
                const followState = getFollowUpState(row.follow_up_date, today);
                const reasons: { label: string; tone: 'red' | 'amber' }[] = [];

                if (expiry.isExpired) reasons.push({ label: expiry.statusLabel, tone: 'red' });
                else if (expiry.isExpiringSoon) reasons.push({ label: expiry.statusLabel, tone: 'amber' });
                if (isNearFreeLimit(row)) {
                  reasons.push({
                    label: `${row.free_invoices_used}/${FREE_INVOICE_LIMIT} free`,
                    tone: 'amber',
                  });
                }
                if (followState === 'overdue') {
                  reasons.push({
                    label: `Follow-up ${formatCalendarDate(row.follow_up_date)}`,
                    tone: 'red',
                  });
                } else if (followState === 'today') {
                  reasons.push({ label: 'Follow-up today', tone: 'amber' });
                }

                return (
                  <li
                    key={row.user_id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-emerald-900/[0.02]"
                  >
                    <button
                      type="button"
                      onClick={onNavigateRestaurants}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {row.restaurant_name ?? 'Unnamed restaurant'}
                      </div>
                      <div className="text-xs text-slate-500 truncate tabular-nums">
                        {row.owner_name ?? '—'} · {getPlanDisplayLabel(row)}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium tabular-nums">
                        {reasons.map((r) => (
                          <span
                            key={r.label}
                            className={r.tone === 'red' ? 'text-red-700' : 'text-amber-800'}
                          >
                            {r.label}
                          </span>
                        ))}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenRestaurantEmail(row)}
                      title="Email restaurant"
                      aria-label={`Email ${row.restaurant_name ?? row.email ?? 'restaurant'}`}
                      className="p-2 text-slate-700 bg-white border border-slate-200 hover:border-emerald-900 hover:text-emerald-900 rounded-md transition-colors shrink-0"
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* #2 Active Customers Overview + #4 Restaurants Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {/* #2 Active Customers Overview */}
        <section className="bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-emerald-900/12 bg-[#0F5132]/[0.05] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0B2E22]">Active customers</h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {payingCustomers.length} paying · {formatINR(summary.customersPlanValue)} total plan value
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateCustomers('all')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap shrink-0"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {summary.activeCustomersOverview.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              No paying customers yet. Deliver an advance lead to start a subscription.
            </div>
          ) : (
            <ul className="divide-y divide-emerald-900/10">
              {summary.activeCustomersOverview.slice(0, 6).map(({ customer, sub }) => {
                const progressPct =
                  sub.dayNumber !== null && sub.totalDays > 0
                    ? Math.min(100, Math.round((sub.dayNumber / sub.totalDays) * 100))
                    : sub.state === 'expired'
                      ? 100
                      : 0;

                return (
                  <li
                    key={customer.id}
                    className="px-4 py-3 space-y-2 hover:bg-emerald-900/[0.02]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onOpenNotes(customer)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-sm font-medium text-slate-900 tabular-nums">
                            {customer.phone_display}
                          </span>
                          {(customer.name || customer.category) && (
                            <span className="text-xs text-slate-500 truncate">
                              {customer.name || customer.category}
                              {customer.name && customer.category ? ` · ${customer.category}` : ''}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-600 tabular-nums flex flex-wrap items-center gap-x-2">
                          <span className="font-semibold text-slate-900">
                            {customer.subscription_price > 0
                              ? formatINR(customer.subscription_price)
                              : 'No plan'}
                          </span>
                          {customer.subscription_days > 0 && (
                            <span className="text-slate-500">/ {customer.subscription_days} days</span>
                          )}
                          {customer.subscription_renews_at && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">·</span>
                              <span>Renews {formatCalendarDate(customer.subscription_renews_at)}</span>
                            </>
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-xs font-semibold tabular-nums mr-1 ${
                            sub.state === 'expired'
                              ? 'text-red-700'
                              : sub.state === 'renewing_soon'
                                ? 'text-amber-800'
                                : sub.state === 'active'
                                  ? 'text-emerald-900'
                                  : 'text-slate-400'
                          }`}
                        >
                          {sub.primary}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenCustomerEmail(customer)}
                          title="Send email"
                          aria-label={`Email ${customer.phone_display}`}
                          className="p-1.5 text-slate-600 bg-white border border-slate-200 hover:border-emerald-900 hover:text-emerald-900 rounded-md transition-colors"
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {sub.state !== 'none' && (
                      <div className="flex items-center gap-2.5">
                        <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              sub.state === 'expired'
                                ? 'bg-red-600'
                                : sub.state === 'renewing_soon'
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-800'
                            }`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        {sub.hint && (
                          <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                            {sub.hint}
                          </span>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* #4 Restaurants Summary */}
        <section className="bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-emerald-900/12 bg-[#0F5132]/[0.05] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0B2E22]">Shop Steward Restaurant</h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {restaurants.length} synced · {paidRestaurantsCount} paid ·{' '}
                {summary.restaurantsTotalInvoices.toLocaleString('en-IN')} total invoices
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateRestaurants}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-900 hover:underline whitespace-nowrap shrink-0"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {!isSupabaseConfigured ? (
            <div className="px-4 py-8 text-center space-y-2">
              <p className="text-xs text-slate-500">
                Connect Supabase to view synced restaurant stats.
              </p>
            </div>
          ) : restaurantsLoading ? (
            <div className="p-4 space-y-3 animate-pulse">
              <div className="h-12 w-full bg-slate-100 rounded" />
              <div className="h-10 w-full bg-slate-100 rounded" />
            </div>
          ) : (
            <div className="divide-y divide-emerald-900/10">
              {/* Plan split mini grid */}
              <div className="grid grid-cols-3 divide-x divide-emerald-900/10 bg-slate-50/50 text-center">
                <div className="py-2.5 px-2">
                  <div className="text-[11px] text-slate-500">FREE</div>
                  <div className="text-lg font-semibold text-slate-900 tabular-nums">
                    {summary.restaurantsFreeCount}
                  </div>
                </div>
                <div className="py-2.5 px-2">
                  <div className="text-[11px] text-slate-500">MONTHLY ₹59</div>
                  <div className="text-lg font-semibold text-emerald-900 tabular-nums">
                    {summary.restaurantsMonthlyCount}
                  </div>
                </div>
                <div className="py-2.5 px-2">
                  <div className="text-[11px] text-slate-500">YEARLY ₹609</div>
                  <div className="text-lg font-semibold text-emerald-900 tabular-nums">
                    {summary.restaurantsYearlyCount}
                  </div>
                </div>
              </div>

              {summary.recentRestaurants.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  No restaurants synced yet.
                </div>
              ) : (
                <ul className="divide-y divide-emerald-900/10">
                  {summary.recentRestaurants.slice(0, 5).map((row) => {
                    const plan = getNormalizedPlan(row);
                    const expiry = getRestaurantExpiryInfo(row);
                    const freePct = Math.min(
                      100,
                      Math.round((row.free_invoices_used / FREE_INVOICE_LIMIT) * 100),
                    );
                    return (
                      <li
                        key={row.user_id}
                        className="px-4 py-3 space-y-1.5 hover:bg-emerald-900/[0.02]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <button
                            type="button"
                            onClick={onNavigateRestaurants}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="text-sm font-medium text-slate-900 truncate">
                              {row.restaurant_name ?? 'Unnamed restaurant'}
                            </div>
                            <div className="text-xs text-slate-500 truncate tabular-nums">
                              {row.owner_name ?? '—'} · {getPlanDisplayLabel(row)} ·{' '}
                              {row.total_invoices.toLocaleString('en-IN')} invoices
                            </div>
                          </button>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right">
                              <span
                                className={`block text-xs font-medium tabular-nums ${
                                  expiry.tone === 'red'
                                    ? 'text-red-700'
                                    : expiry.tone === 'amber'
                                      ? 'text-amber-800'
                                      : expiry.tone === 'emerald'
                                        ? 'text-emerald-900'
                                        : 'text-slate-600'
                                }`}
                              >
                                {expiry.isPaid
                                  ? expiry.statusLabel
                                  : `${row.free_invoices_used}/${FREE_INVOICE_LIMIT} free`}
                              </span>
                              <span className="block text-[11px] text-slate-400 tabular-nums">
                                Synced {formatRelativeTime(row.last_synced_at)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenRestaurantEmail(row)}
                              title="Email restaurant"
                              aria-label={`Email ${row.restaurant_name ?? row.email ?? 'restaurant'}`}
                              className="p-1.5 text-slate-600 bg-white border border-slate-200 hover:border-emerald-900 hover:text-emerald-900 rounded-md transition-colors"
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {plan === 'FREE' && (
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.free_invoices_used >= 25 ? 'bg-amber-600' : 'bg-emerald-800'
                              }`}
                              style={{ width: `${freePct}%` }}
                            />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>

      {/* #5 Recent Notes & Activity */}
      <section className="bg-white/95 border border-emerald-900/15 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-emerald-900/12 bg-[#0F5132]/[0.05] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0B2E22]">Recent notes</h2>
            <p className="text-xs text-slate-500">Latest updates across your leads and customers</p>
          </div>
          <button
            type="button"
            onClick={onAddLead}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add lead
          </button>
        </div>

        {summary.recentNotes.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-500">
            No call notes recorded yet. Click any lead or customer to log your first note.
          </div>
        ) : (
          <ul className="divide-y divide-emerald-900/10">
            {summary.recentNotes.map((item) => {
              const isCustomer = item.status === 'confirmed';
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onOpenNotes(item)}
                    className="w-full px-4 py-3 text-left hover:bg-emerald-900/[0.03] transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-slate-900 tabular-nums">
                          {item.phone_display}
                        </span>
                        {(item.name || item.category) && (
                          <span className="text-xs text-slate-500">
                            {item.name || item.category}
                            {item.name && item.category ? ` · ${item.category}` : ''}
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-medium px-1.5 py-0.5 rounded border ${
                            isCustomer
                              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          {isCustomer ? 'Customer' : 'Lead'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-5 line-clamp-2">
                        {item.latest_note}
                      </p>
                    </div>
                    <time className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                      {formatShortDateTime(item.latest_note_at)}
                    </time>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
