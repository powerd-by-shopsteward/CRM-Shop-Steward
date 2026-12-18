import { useState } from 'react';
import { Check, Copy, Download, RefreshCw } from 'lucide-react';
import { SUPABASE_SCHEMA_SQL } from '../lib/supabase';
import { triggerTextDownload } from '../lib/format';
import { BrandLogo } from './BrandLogo';

interface SupabaseSetupViewProps {
  variant: 'missing_env' | 'missing_schema' | 'permission_denied';
  userEmail?: string | null;
  onContinueLocal?: () => void;
  onRetrySchema?: () => void;
  onSignOut?: () => void;
  retrying?: boolean;
}

export function SupabaseSetupView({
  variant,
  userEmail,
  onContinueLocal,
  onRetrySchema,
  onSignOut,
  retrying = false,
}: SupabaseSetupViewProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      triggerTextDownload('shopsteward-schema.sql', SUPABASE_SCHEMA_SQL, 'text/sql;charset=utf-8');
    }
  }

  function handleDownloadSql() {
    triggerTextDownload('shopsteward-schema.sql', SUPABASE_SCHEMA_SQL, 'text/sql;charset=utf-8');
  }

  const isMissingSchema = variant === 'missing_schema' || variant === 'permission_denied';
  const isPermissionDenied = variant === 'permission_denied';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="h-14 border-b border-slate-200 bg-white px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <BrandLogo size="sm" decorative />
          <span className="text-base font-bold tracking-tight text-slate-900">ShopSteward</span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          {userEmail ? (
            <>
              <span className="hidden sm:inline text-sm text-slate-600 truncate max-w-[220px]">
                {userEmail}
              </span>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-sm font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  Sign out
                </button>
              )}
            </>
          ) : (
            onContinueLocal && (
              <button
                type="button"
                onClick={onContinueLocal}
                className="text-sm font-medium text-emerald-900 hover:text-emerald-950 whitespace-nowrap shrink-0"
              >
                Open browser preview
              </button>
            )
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-8">
            <div className="space-y-3">
              <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                {isPermissionDenied
                  ? 'Update table permissions in Supabase'
                  : isMissingSchema
                    ? 'Update the database schema in Supabase'
                    : 'Connect your Supabase project'}
              </h1>
              <p className="text-sm leading-6 text-slate-600">
                {isPermissionDenied
                  ? 'Your tables exist, but your signed-in role needs table access grants. Copy and run the updated SQL script on the right once in Supabase SQL Editor — it is safe to re-run and keeps all existing data.'
                  : isMissingSchema
                    ? 'Your Supabase account is connected, and a schema update is required (for new subscription and email fields/tables). Run the SQL script on the right once in your Supabase SQL Editor — it is safe to re-run and keeps all existing leads, customers, and notes.'
                    : 'ShopSteward CRM stores your leads, paying customers, timestamped notes, and message templates privately in your own Supabase project using Row Level Security.'}
              </p>
            </div>

            <ol className="space-y-6 border-t border-slate-200 pt-6">
              {!isMissingSchema && (
                <li className="space-y-1.5">
                  <h2 className="text-sm font-semibold text-slate-900">
                    01. Add your Supabase keys to Secrets
                  </h2>
                  <p className="text-sm leading-6 text-slate-600">
                    In your Supabase Dashboard, open Project Settings and copy your Project URL and
                    anon public key. Add them as environment secrets named{' '}
                    <span className="font-mono text-xs text-slate-800">VITE_SUPABASE_URL</span> and{' '}
                    <span className="font-mono text-xs text-slate-800">VITE_SUPABASE_ANON_KEY</span>
                    , then refresh this app.
                  </p>
                </li>
              )}

              <li className="space-y-1.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  {isMissingSchema ? '01.' : '02.'}{' '}
                  {isMissingSchema ? 'Run the updated SQL script' : 'Create the tables and security rules'}
                </h2>
                <p className="text-sm leading-6 text-slate-600">
                  Open SQL Editor in Supabase, create a new query, paste the full script on the
                  right (also saved in <span className="font-mono text-xs text-slate-800">supabase/schema.sql</span>),
                  and click Run.
                </p>
              </li>

              {!isMissingSchema && (
                <li className="space-y-1.5">
                  <h2 className="text-sm font-semibold text-slate-900">
                    03. Enable Email sign-in
                  </h2>
                  <p className="text-sm leading-6 text-slate-600">
                    Under Authentication in Supabase, ensure the Email provider is enabled. Once the
                    keys are added, this screen automatically becomes your private sign-in page.
                  </p>
                </li>
              )}
            </ol>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {isMissingSchema && onRetrySchema ? (
                <button
                  type="button"
                  onClick={onRetrySchema}
                  disabled={retrying}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
                >
                  <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
                  {retrying ? 'Checking tables...' : 'I ran the SQL — continue'}
                </button>
              ) : (
                onContinueLocal && (
                  <>
                    <button
                      type="button"
                      onClick={onContinueLocal}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
                    >
                      Open CRM in browser preview
                    </button>
                    <p className="w-full text-xs leading-5 text-slate-500">
                      Starts empty using local browser storage until you add your Supabase keys. You
                      can export rows to CSV anytime.
                    </p>
                  </>
                )
              )}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50/70">
              <span className="font-mono text-xs text-slate-700 truncate">supabase/schema.sql</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadSql}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy SQL'}
                </button>
              </div>
            </div>
            <pre className="p-4 text-xs leading-5 font-mono text-slate-800 overflow-x-auto max-h-[520px] overflow-y-auto bg-white">
              {SUPABASE_SCHEMA_SQL}
            </pre>
          </div>
        </div>
      </main>
    </div>
  );
}
