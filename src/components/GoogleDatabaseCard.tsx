import React, { useState } from 'react';
import { GoogleSheetsConfig } from '../types';
import {
  Database,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Upload,
  Download,
  LogOut,
  FileSpreadsheet,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

export interface DatabaseCounts {
  tickets: number;
  logs: number;
  notifications: number;
}

interface GoogleDatabaseCardProps {
  config: GoogleSheetsConfig;
  counts: DatabaseCounts;
  googleEmail: string | null;
  isGoogleConnected: boolean;
  isSigningIn: boolean;
  isBusy: boolean;
  statusMessage: string;
  errorMessage: string;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onCreateOrConnectDb: () => Promise<void>;
  onSaveToDb: () => Promise<void>;
  onLoadFromDb: () => Promise<void>;
  onRefreshPublicDb: () => Promise<void>;
  onSaveDefaultDbUrl: (urlOrId: string) => void;
  onToggleAutoSync: (enabled: boolean) => void;
  onClearLocalData: () => void;
  isStaticDbLocked?: boolean;
}

type ConfirmAction = 'create' | 'save' | 'load' | 'clear' | null;

export const GoogleDatabaseCard: React.FC<GoogleDatabaseCardProps> = ({
  config,
  counts,
  googleEmail,
  isGoogleConnected,
  isSigningIn,
  isBusy,
  statusMessage,
  errorMessage,
  onGoogleSignIn,
  onGoogleSignOut,
  onCreateOrConnectDb,
  onSaveToDb,
  onLoadFromDb,
  onRefreshPublicDb,
  onSaveDefaultDbUrl,
  onToggleAutoSync,
  onClearLocalData,
  isStaticDbLocked = false,
}) => {
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [defaultDbInput, setDefaultDbInput] = useState(
    config.databaseSpreadsheetUrl || config.databaseSpreadsheetId || ''
  );

  const confirmCopy: Record<
    Exclude<ConfirmAction, null>,
    { title: string; body: string; cta: string; tone: 'blue' | 'emerald' | 'amber' | 'rose' }
  > = {
    create: {
      title: 'Create or Connect "database" Sheet?',
      body: 'This will search your Google Drive for a Google Sheet named "database". If not found, it will create a new "database" spreadsheet with 4 tabs: Tickets, TicketLogs, Notifications, and Meta. Users and Store Contacts remain in their own default Google Sheets.',
      cta: 'Confirm & Create / Connect',
      tone: 'blue',
    },
    save: {
      title: 'Save & Overwrite "database" Sheet?',
      body: `This will replace the operational rows in your Google Drive "database" spreadsheet with the current app records (${counts.tickets} tickets, ${counts.logs} logs, ${counts.notifications} notifications). Users and Store Contacts are NOT modified.`,
      cta: 'Confirm & Save All',
      tone: 'emerald',
    },
    load: {
      title: 'Load Data from "database" Sheet?',
      body: 'This will replace the current data stored in this browser with the latest records saved inside your Google Drive "database" spreadsheet.',
      cta: 'Confirm & Load',
      tone: 'amber',
    },
    clear: {
      title: 'Clear All Local Tickets & Notifications?',
      body: 'This will delete all cached tickets and notifications from this browser storage so only data from your Google Sheet "database" is shown. Your Google Sheet itself will NOT be modified.',
      cta: 'Clear Local Data',
      tone: 'rose',
    },
  };

  const handleConfirm = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (!action) return;
    if (action === 'create') await onCreateOrConnectDb();
    else if (action === 'save') await onSaveToDb();
    else if (action === 'load') await onLoadFromDb();
    else if (action === 'clear') onClearLocalData();
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3.5 bg-[#0c2340] text-amber-400 rounded-2xl shadow-sm">
            <Database className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Google Drive &quot;database&quot; Spreadsheet
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Store operational data (Tickets, Step Logs, Notifications) in a Google Sheet named <strong>database</strong>. Users login uses the default <strong>users</strong> sheet and store list uses the default <strong>Store Contacts</strong> sheet.
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border shrink-0 ${
            isGoogleConnected
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-slate-50 border-slate-200 text-slate-600'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isGoogleConnected ? 'bg-emerald-500' : 'bg-slate-400'
            }`}
          />
          <span>{isGoogleConnected ? 'Google Connected' : 'Not Connected'}</span>
        </span>
      </div>

      {/* Data Tabs Preview Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        {(
          [
            { label: 'Tickets', value: counts.tickets },
            { label: 'TicketLogs', value: counts.logs },
            { label: 'Notifications', value: counts.notifications },
          ] as const
        ).map((item) => (
          <div
            key={item.label}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {item.label}
            </p>
            <p className="text-lg font-extrabold text-slate-900 mt-0.5">{item.value}</p>
          </div>
        ))}
      </div>

      {statusMessage && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-start gap-2.5 text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-start gap-2.5 text-xs font-medium">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Default Auto-Load Public Database Sheet Strip */}
      <div className="rounded-xl bg-blue-50/60 border border-blue-200 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-[#0c2340]">
            Default Public &quot;database&quot; Sheet (Auto-Loads on App Start)
          </p>
          <span
            className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
              config.databaseSpreadsheetId
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-white border-slate-300 text-slate-500'
            }`}
          >
            {isStaticDbLocked
              ? 'Default Locked'
              : config.databaseSpreadsheetId
                ? 'Auto-Load Active'
                : 'Not Set'}
          </span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            readOnly={isStaticDbLocked}
            value={
              isStaticDbLocked
                ? config.databaseSpreadsheetUrl || config.databaseSpreadsheetId || ''
                : defaultDbInput
            }
            onChange={(e) => setDefaultDbInput(e.target.value)}
            placeholder="Paste publicly shared 'database' Google Sheet link or ID..."
            className={`flex-1 px-3 py-2 border rounded-lg text-xs font-mono focus:outline-none ${
              isStaticDbLocked
                ? 'bg-slate-100 border-slate-300 text-slate-600 cursor-not-allowed'
                : 'bg-white border-blue-200 text-slate-800 focus:border-blue-600'
            }`}
          />
          {!isStaticDbLocked && (
            <button
              type="button"
              onClick={() => onSaveDefaultDbUrl(defaultDbInput)}
              className="px-3.5 py-2 bg-[#0c2340] hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              Set Default
            </button>
          )}
          {config.databaseSpreadsheetId && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onRefreshPublicDb}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white hover:bg-blue-50 border border-blue-300 text-[#1e40af] rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
              <span>Reload Now</span>
            </button>
          )}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setConfirmAction('clear')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Old Local Data</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-600">
          {config.databaseLastLoaded
            ? `Last auto-loaded: ${config.databaseLastLoaded}`
            : 'Once linked and shared as "Anyone with the link → Viewer", the app loads this database automatically on startup without signing in as Admin.'}
        </p>
      </div>

      {/* Signed-Out: Official-style Sign in with Google button */}
      {!isGoogleConnected ? (
        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#1e40af]" />
              Connect Google Drive &amp; Google Sheets
            </p>
            <p className="text-xs text-slate-600 max-w-xl leading-relaxed">
              Sign in with your Google account to create or open the <strong>database</strong> spreadsheet in your Google Drive and keep all app records backed up and synced across devices.
            </p>
          </div>

          <button
            type="button"
            onClick={onGoogleSignIn}
            disabled={isSigningIn}
            className="inline-flex items-center justify-center gap-3 px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 shadow-sm transition-all cursor-pointer shrink-0 disabled:opacity-60"
          >
            <svg
              version="1.1"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 48 48"
              className="w-5 h-5 shrink-0"
              aria-hidden="true"
            >
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
              <path fill="none" d="M0 0h48v48H0z" />
            </svg>
            <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Connected Account & File Status */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs text-slate-600">
                Signed in as{' '}
                <strong className="text-slate-900">{googleEmail || 'Google Account'}</strong>
              </p>
              {config.databaseSpreadsheetId ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    database
                  </span>
                  {config.databaseSpreadsheetUrl && (
                    <a
                      href={config.databaseSpreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#1e40af] hover:underline font-semibold"
                    >
                      <span>Open in Google Sheets</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {config.databaseLastSaved && (
                    <span className="text-slate-500">· Saved: {config.databaseLastSaved}</span>
                  )}
                </div>
              ) : (
                <p className="text-xs text-amber-700 font-medium">
                  No &quot;database&quot; spreadsheet linked yet — click Create / Connect below.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onGoogleSignOut}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Disconnect Google</span>
            </button>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setConfirmAction('create')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1e40af] hover:bg-blue-800 disabled:bg-blue-400 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
            >
              {isBusy ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              <span>
                {config.databaseSpreadsheetId
                  ? 'Reconnect / Verify "database"'
                  : 'Create "database" in Google Drive'}
              </span>
            </button>

            <button
              type="button"
              disabled={isBusy || !config.databaseSpreadsheetId}
              onClick={() => setConfirmAction('save')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Save All Data to Sheet</span>
            </button>

            <button
              type="button"
              disabled={isBusy || !config.databaseSpreadsheetId}
              onClick={() => setConfirmAction('load')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-amber-50 disabled:opacity-50 border border-amber-300 text-amber-800 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Load Data from Sheet</span>
            </button>
          </div>

          {/* Auto-Sync Toggle */}
          {config.databaseSpreadsheetId && (
            <label className="inline-flex items-center gap-2.5 text-xs text-slate-700 font-medium cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={Boolean(config.databaseAutoSync)}
                onChange={(e) => onToggleAutoSync(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#1e40af] focus:ring-blue-500"
              />
              <span>
                Auto-save changes to <strong>database</strong> Google Sheet while signed in
              </span>
            </label>
          )}
        </div>
      )}

      {/* Custom In-App Confirmation Modal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmAction(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">
                {confirmCopy[confirmAction].title}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Cancel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmCopy[confirmAction].body}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className={`px-4 py-2 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer ${
                  confirmCopy[confirmAction].tone === 'emerald'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : confirmCopy[confirmAction].tone === 'amber'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : confirmCopy[confirmAction].tone === 'rose'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-[#1e40af] hover:bg-blue-800'
                }`}
              >
                {confirmCopy[confirmAction].cta}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
