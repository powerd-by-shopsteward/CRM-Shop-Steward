import {
  CalendarClock,
  Database,
  Download,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  UserCheck,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  LEAD_STATUSES,
  type ActivePage,
  type LeadStatus,
  type SidebarFilter,
} from '../types/crm';
import { BrandLogo } from './BrandLogo';

export interface FilterCounts {
  todayUrgent: number;
  all: number;
  due_today: number;
  customers: number;
  renewingOrExpired: number;
  restaurantsUrgent: number;
  byStatus: Record<LeadStatus, number>;
}

interface SidebarProps {
  activePage: ActivePage;
  activeFilter: SidebarFilter;
  counts: FilterCounts;
  userEmail: string | null;
  isLocalPreview: boolean;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onSelectToday: () => void;
  onSelectFilter: (filter: SidebarFilter) => void;
  onSelectCustomers: () => void;
  onSelectRestaurants: () => void;
  onSelectTemplates: () => void;
  onExportCsv: () => void;
  onSignOut: () => void;
  onOpenSupabaseSetup: () => void;
}

const STATUS_SHORT_CODE: Record<LeadStatus, string> = {
  new: 'NW',
  interested: 'IN',
  hold: 'HL',
  advance: 'AD',
  not_interested: 'NO',
};

export function Sidebar({
  activePage,
  activeFilter,
  counts,
  userEmail,
  isLocalPreview,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onSelectToday,
  onSelectFilter,
  onSelectCustomers,
  onSelectRestaurants,
  onSelectTemplates,
  onExportCsv,
  onSignOut,
  onOpenSupabaseSetup,
}: SidebarProps) {
  function pickToday() {
    onSelectToday();
    onCloseMobile();
  }

  function pickFilter(filter: SidebarFilter) {
    onSelectFilter(filter);
    onCloseMobile();
  }

  function pickCustomers() {
    onSelectCustomers();
    onCloseMobile();
  }

  function pickRestaurants() {
    onSelectRestaurants();
    onCloseMobile();
  }

  function pickTemplates() {
    onSelectTemplates();
    onCloseMobile();
  }

  function renderNavContent(isCompact: boolean) {
    const activeTabClass = 'bg-[#E6F4EC] text-[#0B2E22] font-semibold border border-[#E6F4EC]';
    const inactiveTabClass =
      'text-emerald-50/90 hover:bg-white/10 hover:text-white border border-transparent';

    return (
      <div
        className={`flex flex-col h-full bg-[#0F3D2E] text-emerald-50 border-r border-emerald-950/60 select-none ${
          isCompact ? 'w-16' : 'w-60'
        }`}
      >
        {/* Header / Brand + Collapse toggle */}
        <div
          className={`h-14 flex items-center border-b border-white/12 shrink-0 ${
            isCompact ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          {!isCompact && (
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo size="sm" onDark decorative />
              <span className="text-base font-bold tracking-tight text-white whitespace-nowrap truncate">
                ShopSteward
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleCollapse}
            title={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
            className="group hidden lg:inline-flex items-center justify-center w-8 h-8 text-emerald-100/80 hover:text-white hover:bg-white/10 rounded-md transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-200"
          >
            {isCompact ? (
              <>
                <BrandLogo size="sm" onDark decorative className="group-hover:hidden group-focus-visible:hidden" />
                <PanelLeftOpen className="w-4 h-4 hidden group-hover:block group-focus-visible:block" />
              </>
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close menu"
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 -mr-1 text-emerald-100/80 hover:text-white hover:bg-white/10 rounded-md transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav
          className={`flex-1 overflow-y-auto py-4 space-y-5 ${isCompact ? 'px-2' : 'px-3'}`}
          aria-label="CRM views"
        >
          <div className="space-y-1">
            {isCompact ? (
              <>
                <button
                  type="button"
                  onClick={pickToday}
                  title={`Today (${counts.todayUrgent} action items)`}
                  aria-label={`Today, ${counts.todayUrgent} action items`}
                  className={`w-full flex flex-col items-center justify-center py-2 rounded-md transition-colors ${
                    activePage === 'today' ? activeTabClass : inactiveTabClass
                  }`}
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span
                    className={`mt-0.5 text-[10px] leading-none tabular-nums ${
                      activePage === 'today'
                        ? counts.todayUrgent > 0
                          ? 'text-amber-800 font-semibold'
                          : 'text-[#0F5132]'
                        : counts.todayUrgent > 0
                          ? 'text-amber-300 font-semibold'
                          : 'text-emerald-200/80'
                    }`}
                  >
                    {counts.todayUrgent}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => pickFilter('all')}
                  title={`All leads (${counts.all})`}
                  aria-label={`All leads, ${counts.all}`}
                  className={`w-full flex flex-col items-center justify-center py-2 rounded-md transition-colors ${
                    activePage === 'leads' && activeFilter === 'all'
                      ? activeTabClass
                      : inactiveTabClass
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span
                    className={`mt-0.5 text-[10px] leading-none tabular-nums ${
                      activePage === 'leads' && activeFilter === 'all'
                        ? 'text-[#0F5132]'
                        : 'text-emerald-200/80'
                    }`}
                  >
                    {counts.all}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => pickFilter('due_today')}
                  title={`Due today (${counts.due_today})`}
                  aria-label={`Due today, ${counts.due_today}`}
                  className={`w-full flex flex-col items-center justify-center py-2 rounded-md transition-colors ${
                    activePage === 'leads' && activeFilter === 'due_today'
                      ? activeTabClass
                      : inactiveTabClass
                  }`}
                >
                  <CalendarClock className="w-4 h-4" />
                  <span
                    className={`mt-0.5 text-[10px] leading-none tabular-nums ${
                      activePage === 'leads' && activeFilter === 'due_today'
                        ? counts.due_today > 0
                          ? 'text-amber-800 font-semibold'
                          : 'text-[#0F5132]'
                        : counts.due_today > 0
                          ? 'text-amber-300 font-semibold'
                          : 'text-emerald-200/80'
                    }`}
                  >
                    {counts.due_today}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={pickCustomers}
                  title={`Customers (${counts.customers})`}
                  aria-label={`Customers, ${counts.customers}`}
                  className={`w-full flex flex-col items-center justify-center py-2 rounded-md transition-colors ${
                    activePage === 'customers' ? activeTabClass : inactiveTabClass
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  <span
                    className={`mt-0.5 text-[10px] leading-none tabular-nums ${
                      activePage === 'customers'
                        ? counts.renewingOrExpired > 0
                          ? 'text-amber-800 font-semibold'
                          : 'text-[#0F5132]'
                        : counts.renewingOrExpired > 0
                          ? 'text-amber-300 font-semibold'
                          : 'text-emerald-200/80'
                    }`}
                  >
                    {counts.customers}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={pickRestaurants}
                  title={`Shop Steward Restaurant (${counts.restaurantsUrgent} urgent)`}
                  aria-label={`Shop Steward Restaurant, ${counts.restaurantsUrgent} urgent`}
                  className={`w-full flex flex-col items-center justify-center py-2 rounded-md transition-colors ${
                    activePage === 'restaurants' ? activeTabClass : inactiveTabClass
                  }`}
                >
                  <UtensilsCrossed className="w-4 h-4" />
                  {counts.restaurantsUrgent > 0 && (
                    <span
                      className={`mt-0.5 text-[10px] leading-none font-semibold tabular-nums ${
                        activePage === 'restaurants' ? 'text-amber-800' : 'text-amber-300'
                      }`}
                    >
                      {counts.restaurantsUrgent}
                    </span>
                  )}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={pickToday}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                    activePage === 'today' ? activeTabClass : inactiveTabClass
                  }`}
                >
                  <span>Today</span>
                  <span
                    className={`text-xs tabular-nums ${
                      activePage === 'today'
                        ? counts.todayUrgent > 0
                          ? 'text-amber-800 font-semibold'
                          : 'text-[#0F5132]'
                        : counts.todayUrgent > 0
                          ? 'text-amber-300 font-semibold'
                          : 'text-emerald-200/80'
                    }`}
                  >
                    {counts.todayUrgent}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => pickFilter('all')}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                    activePage === 'leads' && activeFilter === 'all'
                      ? activeTabClass
                      : inactiveTabClass
                  }`}
                >
                  <span>All leads</span>
                  <span
                    className={`text-xs tabular-nums ${
                      activePage === 'leads' && activeFilter === 'all'
                        ? 'text-[#0F5132]'
                        : 'text-emerald-200/80'
                    }`}
                  >
                    {counts.all}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => pickFilter('due_today')}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                    activePage === 'leads' && activeFilter === 'due_today'
                      ? activeTabClass
                      : inactiveTabClass
                  }`}
                >
                  <span>Due today</span>
                  <span
                    className={`text-xs tabular-nums ${
                      activePage === 'leads' && activeFilter === 'due_today'
                        ? counts.due_today > 0
                          ? 'text-amber-800 font-semibold'
                          : 'text-[#0F5132]'
                        : counts.due_today > 0
                          ? 'text-amber-300 font-semibold'
                          : 'text-emerald-200/80'
                    }`}
                  >
                    {counts.due_today}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={pickCustomers}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                    activePage === 'customers' ? activeTabClass : inactiveTabClass
                  }`}
                >
                  <span>Customers</span>
                  <span
                    className={`text-xs tabular-nums ${
                      activePage === 'customers'
                        ? counts.renewingOrExpired > 0
                          ? 'text-amber-800 font-semibold'
                          : 'text-[#0F5132]'
                        : counts.renewingOrExpired > 0
                          ? 'text-amber-300 font-semibold'
                          : 'text-emerald-200/80'
                    }`}
                  >
                    {counts.customers}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={pickRestaurants}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                    activePage === 'restaurants' ? activeTabClass : inactiveTabClass
                  }`}
                >
                  <span className="truncate">Shop Steward Restaurant</span>
                  {counts.restaurantsUrgent > 0 && (
                    <span
                      className={`text-xs font-semibold tabular-nums shrink-0 ${
                        activePage === 'restaurants' ? 'text-amber-800' : 'text-amber-300'
                      }`}
                    >
                      {counts.restaurantsUrgent}
                    </span>
                  )}
                </button>
              </>
            )}
          </div>

          <div className="border-t border-white/12 pt-4 space-y-1">
            {!isCompact && (
              <div className="px-3 pb-1 text-xs font-medium text-emerald-200/75">Lead status</div>
            )}
            {LEAD_STATUSES.map((st) => {
              const isActive = activePage === 'leads' && activeFilter === st.value;
              const statusKey = st.value as LeadStatus;
              const count = counts.byStatus[statusKey];
              if (isCompact) {
                return (
                  <button
                    key={st.value}
                    type="button"
                    onClick={() => pickFilter(statusKey)}
                    title={`${st.label} (${count})`}
                    aria-label={`${st.label}, ${count}`}
                    className={`w-full flex flex-col items-center justify-center py-1.5 rounded-md transition-colors ${
                      isActive ? activeTabClass : inactiveTabClass
                    }`}
                  >
                    <span className="text-[11px] font-semibold leading-tight tracking-tight">
                      {STATUS_SHORT_CODE[statusKey]}
                    </span>
                    <span
                      className={`text-[10px] leading-none mt-0.5 tabular-nums ${
                        isActive ? 'text-[#0F5132]' : 'text-emerald-200/75'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              }
              return (
                <button
                  key={st.value}
                  type="button"
                  onClick={() => pickFilter(statusKey)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                    isActive ? activeTabClass : inactiveTabClass
                  }`}
                >
                  <span>{st.label}</span>
                  <span
                    className={`text-xs tabular-nums ${
                      isActive ? 'text-[#0F5132]' : 'text-emerald-200/80'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="border-t border-white/12 pt-4 space-y-1">
            {!isCompact && (
              <div className="px-3 pb-1 text-xs font-medium text-emerald-200/75">Tools</div>
            )}
            <button
              type="button"
              onClick={pickTemplates}
              title="Message templates"
              aria-label="Message templates"
              className={`w-full flex items-center rounded-md transition-colors whitespace-nowrap ${
                isCompact ? 'justify-center py-2.5' : 'gap-2.5 px-3 py-2 text-sm'
              } ${activePage === 'templates' ? activeTabClass : inactiveTabClass}`}
            >
              <MessageSquareText
                className={`w-4 h-4 shrink-0 ${
                  activePage === 'templates' ? 'text-[#0B2E22]' : 'text-emerald-200/85'
                }`}
              />
              {!isCompact && <span>Templates</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                onExportCsv();
                onCloseMobile();
              }}
              title="Export CSV"
              aria-label="Export CSV"
              className={`w-full flex items-center rounded-md transition-colors whitespace-nowrap ${
                isCompact ? 'justify-center py-2.5' : 'gap-2.5 px-3 py-2 text-sm'
              } ${inactiveTabClass}`}
            >
              <Download className="w-4 h-4 text-emerald-200/85 shrink-0" />
              {!isCompact && <span>Export CSV</span>}
            </button>
          </div>
        </nav>

        {/* Footer */}
        <div className="p-3 border-t border-white/12 shrink-0">
          {isLocalPreview ? (
            isCompact ? (
              <button
                type="button"
                onClick={() => {
                  onOpenSupabaseSetup();
                  onCloseMobile();
                }}
                title="Connect Supabase"
                aria-label="Connect Supabase"
                className="w-full h-9 inline-flex items-center justify-center bg-[#E6F4EC] text-[#0B2E22] hover:bg-white rounded-md transition-colors"
              >
                <Database className="w-4 h-4" />
              </button>
            ) : (
              <div className="px-1.5 py-1 space-y-2">
                <p className="text-xs leading-5 text-emerald-100/80">
                  Browser preview storage. Connect Supabase to save and sync your data.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onOpenSupabaseSetup();
                    onCloseMobile();
                  }}
                  className="w-full px-3 py-2 text-xs font-semibold text-[#0B2E22] bg-[#E6F4EC] hover:bg-white rounded-md transition-colors whitespace-nowrap"
                >
                  Connect Supabase
                </button>
              </div>
            )
          ) : isCompact ? (
            <button
              type="button"
              onClick={onSignOut}
              title={userEmail ? `Sign out (${userEmail})` : 'Sign out'}
              aria-label="Sign out"
              className="w-full h-9 inline-flex items-center justify-center text-emerald-100/85 hover:text-white hover:bg-white/10 rounded-md transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          ) : (
            <div className="px-1.5 py-1 space-y-2">
              {userEmail && (
                <p className="text-xs text-emerald-100/80 truncate" title={userEmail}>
                  {userEmail}
                </p>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-100 hover:text-white transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">
        {renderNavContent(collapsed)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{renderNavContent(false)}</aside>
        </div>
      )}
    </>
  );
}
