import React, { useState, useEffect } from 'react';
import {
  GoogleSheetsConfig,
  Language,
  MovementTicket,
  NotificationItem,
  StoreItem,
} from '../types';
import {
  STATIC_STORE_CONTACTS_URL,
  STATIC_USERS_SHEET_URL,
} from '../services/googleDriveService';
import { FirebaseDatabaseCard } from './FirebaseDatabaseCard';
import {
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  HelpCircle,
  Database,
  Lock,
  Upload,
} from 'lucide-react';

interface GoogleSheetsViewProps {
  config: GoogleSheetsConfig;
  tickets: MovementTicket[];
  notifications: NotificationItem[];
  locations: string[];
  stores: StoreItem[];
  usersCount: number;
  firebaseErrorMessage?: string;
  onSyncPublicSheet: (params: {
    publicSheetUrl: string;
    locationsTab?: string;
    storesTab?: string;
    usersTab?: string;
    usersSheetUrl?: string;
    storeColumnMode?: 'column_f' | 'auto';
  }) => Promise<{
    locationsCount: number;
    storesCount: number;
    usersCount: number;
    skippedInactiveStoresCount?: number;
    warnings: string[];
  }>;
  onImportMasterFiles?: (params: {
    storesFile?: File | null;
    usersFile?: File | null;
  }) => Promise<{
    locationsCount: number;
    storesCount: number;
    usersCount: number;
    skippedInactiveStoresCount?: number;
    warnings: string[];
  }>;
  lang: Language;
}

export const GoogleSheetsView: React.FC<GoogleSheetsViewProps> = ({
  config,
  tickets,
  notifications,
  locations,
  stores,
  usersCount,
  firebaseErrorMessage,
  onSyncPublicSheet,
  onImportMasterFiles,
  lang,
}) => {
  const isStaticUrlLocked = Boolean(STATIC_STORE_CONTACTS_URL.trim());
  const isStaticUsersLocked = Boolean(STATIC_USERS_SHEET_URL.trim());
  const [publicSheetUrl, setPublicSheetUrl] = useState(
    isStaticUrlLocked ? STATIC_STORE_CONTACTS_URL : config.publicSheetUrl || ''
  );
  const [storesTab, setStoresTab] = useState(config.storesTab || '');
  const [usersTab, setUsersTab] = useState(config.usersTab || '');
  const [usersSheetUrl, setUsersSheetUrl] = useState(
    isStaticUsersLocked ? STATIC_USERS_SHEET_URL : config.usersSheetUrl || ''
  );

  // Sync inputs when shared URLs arrive from Firestore
  useEffect(() => {
    if (!isStaticUrlLocked && config.publicSheetUrl && !publicSheetUrl) {
      setPublicSheetUrl(config.publicSheetUrl);
    }
    if (!isStaticUsersLocked && config.usersSheetUrl && !usersSheetUrl) {
      setUsersSheetUrl(config.usersSheetUrl);
    }
    if (config.storesTab && !storesTab) setStoresTab(config.storesTab);
    if (config.usersTab && !usersTab) setUsersTab(config.usersTab);
  }, [
    config.publicSheetUrl,
    config.usersSheetUrl,
    config.storesTab,
    config.usersTab,
    isStaticUrlLocked,
    isStaticUsersLocked,
    publicSheetUrl,
    usersSheetUrl,
    storesTab,
    usersTab,
  ]);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncSuccess, setSyncSuccess] = useState('');
  const [syncWarnings, setSyncWarnings] = useState<string[]>([]);
  const [syncError, setSyncError] = useState('');

  const [storesFile, setStoresFile] = useState<File | null>(null);
  const [usersFile, setUsersFile] = useState<File | null>(null);
  const [isImportingFiles, setIsImportingFiles] = useState(false);

  const isAr = lang === 'ar';

  const handleImportFiles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportMasterFiles) return;
    if (!storesFile && !usersFile) {
      setSyncError('Please select at least one Excel (.xlsx / .xls) or CSV file to upload.');
      return;
    }
    setSyncError('');
    setSyncSuccess('');
    setSyncWarnings([]);
    setIsImportingFiles(true);

    try {
      const result = await onImportMasterFiles({ storesFile, usersFile });
      const parts: string[] = [];
      if (result.storesCount > 0) {
        parts.push(
          `${result.storesCount} active stores` +
            (result.skippedInactiveStoresCount
              ? ` (${result.skippedInactiveStoresCount} inactive hidden)`
              : '')
        );
      }
      if (result.usersCount > 0) {
        parts.push(`${result.usersCount} users`);
      }
      setSyncSuccess(
        parts.length > 0
          ? `Saved static master database to Firebase: ${parts.join(', ')}. Every device will load these automatically.`
          : 'Processed uploaded file(s) and updated Firebase.'
      );
      if (result.warnings.length > 0) {
        setSyncWarnings(result.warnings);
      }
      setStoresFile(null);
      setUsersFile(null);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Failed to parse uploaded Excel/CSV file.'
      );
    } finally {
      setIsImportingFiles(false);
    }
  };

  const handleSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncError('');
    setSyncSuccess('');
    setSyncWarnings([]);
    setIsSyncing(true);

    try {
      const result = await onSyncPublicSheet({
        publicSheetUrl: (isStaticUrlLocked ? STATIC_STORE_CONTACTS_URL : publicSheetUrl).trim(),
        storesTab: storesTab.trim() || undefined,
        usersTab: usersTab.trim() || undefined,
        usersSheetUrl:
          (isStaticUsersLocked ? STATIC_USERS_SHEET_URL : usersSheetUrl).trim() || undefined,
        storeColumnMode: 'column_f',
      });

      setSyncSuccess(
        `Synced & saved to cloud: ${result.storesCount} active stores` +
          (result.skippedInactiveStoresCount
            ? ` (${result.skippedInactiveStoresCount} inactive hidden)`
            : '') +
          (result.usersCount > 0 ? `, ${result.usersCount} users` : '') +
          '.'
      );
      if (result.warnings.length > 0) {
        setSyncWarnings(result.warnings);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to fetch data from Google Sheet.');
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto pb-12 space-y-6">
      {/* Firebase Firestore Cloud Database Summary & CSV Export */}
      <FirebaseDatabaseCard
        tickets={tickets}
        notifications={notifications}
        usersCount={usersCount}
        storesCount={stores.length}
        errorMessage={firebaseErrorMessage}
      />

      {/* Store Contacts & Users Google Sheets Sync */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-2xl">
              <Database className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {isAr
                  ? 'ملف جهات اتصال المتاجر والمستخدمين'
                  : 'Store Contacts & Users Sheets (Master Lists)'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {isAr
                  ? 'يتم تحميل قائمة المتاجر والمستخدمين ومشاركتها تلقائياً عبر Firebase لجميع الأجهزة.'
                  : 'Sync once from your public Google Sheets. The links, active stores, and employee roster are saved in Firebase so every device loads them automatically.'}
              </p>
            </div>
          </div>
        </div>

        {/* Current populated counts */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Store Locations
            </p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">
              {new Set(
                stores
                  .map((s) => (s.storeLocation || '').trim().replace(/\s+/g, ' ').toLowerCase())
                  .filter(Boolean)
              ).size || locations.length}
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Active Stores
            </p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">{stores.length}</p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Users Loaded
            </p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">{usersCount}</p>
          </div>
        </div>

        {syncSuccess && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-start gap-2.5 text-sm">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <span>{syncSuccess}</span>
          </div>
        )}

        {syncWarnings.length > 0 && (
          <div className="p-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl space-y-1 text-xs">
            {syncWarnings.map((w, i) => (
              <p key={i}>• {w}</p>
            ))}
          </div>
        )}

        {syncError && (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-start gap-2.5 text-sm">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <span>{syncError}</span>
          </div>
        )}

        <form onSubmit={handleSync} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Store Contacts Google Sheet URL
              </label>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                <Lock className="w-3 h-3" />
                {isStaticUrlLocked ? 'Static Locked' : 'Column F Only'}
              </span>
            </div>
            <input
              type="url"
              required={!usersSheetUrl.trim() && !isStaticUsersLocked}
              readOnly={isStaticUrlLocked}
              value={publicSheetUrl}
              onChange={(e) => setPublicSheetUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit?usp=sharing"
              className={`w-full px-4 py-3 border rounded-xl text-sm font-mono focus:outline-none ${
                isStaticUrlLocked
                  ? 'bg-slate-100 border-slate-300 text-slate-600 cursor-not-allowed'
                  : 'bg-white border-slate-300 text-slate-800 focus:border-blue-600'
              }`}
            />
            <p className="text-[11px] text-slate-500 mt-1.5">
              Column mapping: <strong>A</strong> = Store Status (Active only), <strong>C</strong> = Brand Name, <strong>D</strong> = Location, <strong>F</strong> = Store Name, <strong>G</strong> = Email ID, <strong>H</strong> = Contact #.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Stores Tab Name (Optional)
              </label>
              <input
                type="text"
                value={storesTab}
                onChange={(e) => setStoresTab(e.target.value)}
                placeholder="e.g. Store Contacts (leave blank for 1st tab)"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Users Tab Name (Optional)
              </label>
              <input
                type="text"
                value={usersTab}
                onChange={(e) => setUsersTab(e.target.value)}
                placeholder="e.g. Users"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Users Sheet URL (users.xlsx / Google Sheets)
              </label>
              {isStaticUsersLocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Lock className="w-3 h-3" />
                  Static Locked
                </span>
              )}
            </div>
            <input
              type="url"
              readOnly={isStaticUsersLocked}
              value={usersSheetUrl}
              onChange={(e) => setUsersSheetUrl(e.target.value)}
              placeholder="Paste public Google Sheets URL for users (Employee ID / Number, Name, Designation, Contact)"
              className={`w-full px-3 py-2 border rounded-xl text-xs font-mono focus:outline-none ${
                isStaticUsersLocked
                  ? 'bg-slate-100 border-slate-300 text-slate-600 cursor-not-allowed'
                  : 'bg-white border-slate-300 text-slate-800 focus:border-blue-600'
              }`}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <div className="text-xs text-slate-500">
              {config.lastSynced
                ? `Last synced: ${config.lastSynced}`
                : 'Not synced from Google Sheets yet.'}
            </div>
            <button
              type="submit"
              disabled={isSyncing}
              className="px-6 py-3 bg-[#1e40af] hover:bg-blue-800 disabled:bg-blue-400 text-white font-semibold rounded-xl text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing & Saving...' : 'Sync Stores & Users to Firebase'}</span>
            </button>
          </div>
        </form>

        {onImportMasterFiles && (
          <form
            onSubmit={handleImportFiles}
            className="border-t border-slate-200 pt-5 space-y-4"
          >
            <div>
              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Upload className="w-4 h-4 text-emerald-600" />
                Upload Excel / CSV Files from Google Drive (Static Firebase Database)
              </h4>
              <p className="text-xs text-slate-500 mt-1">
                Download your Store Contacts &amp; Users files from Google Drive and upload them
                here once. They are saved directly in Firebase so every login uses them automatically
                with zero external dependency.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  1. Store Contacts File (.xlsx / .csv)
                </label>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => setStoresFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
                />
                {storesFile && (
                  <p className="text-[11px] font-medium text-emerald-700 truncate">
                    Selected: {storesFile.name}
                  </p>
                )}
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  2. Users Roster File (.xlsx / .csv)
                </label>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => setUsersFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
                />
                {usersFile && (
                  <p className="text-[11px] font-medium text-emerald-700 truncate">
                    Selected: {usersFile.name}
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isImportingFiles || (!storesFile && !usersFile)}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-semibold rounded-xl text-xs sm:text-sm shadow-sm transition-all flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {isImportingFiles
                    ? 'Saving Static DB to Firebase...'
                    : 'Import & Save to Firebase'}
                </span>
              </button>
            </div>
          </form>
        )}

        <div className="border-t border-slate-200 pt-5 space-y-2.5">
          <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-blue-600" />
            How master lists stay synced (100% Free):
          </h4>
          <ol className="list-decimal list-inside text-xs text-slate-600 space-y-1.5 leading-relaxed">
            <li>Open your <strong>Store Contacts</strong> and <strong>users</strong> Google Sheets and set Share → <strong>Anyone with the link → Viewer</strong>.</li>
            <li>Paste the links above and click <strong>Sync Stores &amp; Users to Firebase</strong> once.</li>
            <li>Both links, active stores, locations, and employee roster (without passwords) are stored in Firebase so every device loads them automatically.</li>
          </ol>

          {stores.some((s) => s.email || s.mobile || s.storeLocation || s.brand || s.status) && (
            <div className="pt-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2">
                Loaded Active Stores Preview (first 5)
              </p>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Col A: Status</th>
                      <th className="px-3 py-2">Col D: Location</th>
                      <th className="px-3 py-2">Col C: Brand</th>
                      <th className="px-3 py-2">Col F: Store</th>
                      <th className="px-3 py-2">Col G: Email ID</th>
                      <th className="px-3 py-2">Col H: Contact #</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stores.slice(0, 5).map((s) => (
                      <tr key={s.id}>
                        <td className="px-3 py-2 text-emerald-700 font-medium">
                          {s.status || 'Active'}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{s.storeLocation || '—'}</td>
                        <td className="px-3 py-2 font-medium text-blue-700">{s.brand || '—'}</td>
                        <td className="px-3 py-2 font-semibold text-slate-800">{s.name}</td>
                        <td className="px-3 py-2 text-slate-600">{s.email || '—'}</td>
                        <td className="px-3 py-2 font-mono text-slate-700">{s.mobile || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
