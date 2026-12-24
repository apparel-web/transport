import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  MovementTicket,
  NotificationItem,
} from '../types';
import { parseCsvRows } from './googleDriveService';

/**
 * Paste your publicly shared "database" Google Sheet URL here (Share -> Anyone with the link -> Viewer)
 * to lock it as the default database loaded automatically on startup for all users/devices.
 */
export const STATIC_DATABASE_SHEET_URL = '';

/**
 * Paste your deployed Google Apps Script Web App URL (Deploy -> Web app -> Anyone)
 * to allow ALL users (Admin, Store Manager, Driver) to read & write the "database"
 * Google Sheet automatically with NO Google sign-in required.
 */
export const STATIC_DATABASE_APPS_SCRIPT_URL = '';

export function getEffectiveAppsScriptUrl(savedUrl?: string): string {
  return STATIC_DATABASE_APPS_SCRIPT_URL.trim() || (savedUrl || '').trim();
}

export function extractSpreadsheetId(input?: string): string {
  const clean = (input || '').trim();
  if (!clean) return '';
  const match = clean.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(clean)) return clean;
  return '';
}

export function getEffectiveDatabaseSpreadsheetId(savedId?: string): string {
  return extractSpreadsheetId(STATIC_DATABASE_SHEET_URL) || extractSpreadsheetId(savedId);
}

export function getEffectiveDatabaseSpreadsheetUrl(savedUrl?: string, savedId?: string): string {
  const staticUrl = STATIC_DATABASE_SHEET_URL.trim();
  if (staticUrl) return staticUrl;
  if (savedUrl && savedUrl.trim()) return savedUrl.trim();
  const id = extractSpreadsheetId(savedId);
  return id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : '';
}

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
];

export const DATABASE_FILE_NAME = 'database';

export const DB_TABS = {
  tickets: 'Tickets',
  ticketLogs: 'TicketLogs',
  notifications: 'Notifications',
  meta: 'Meta',
} as const;

export interface DatabaseSnapshot {
  tickets: MovementTicket[];
  notifications: NotificationItem[];
}

export interface DatabaseFileInfo {
  id: string;
  name: string;
  url: string;
  created: boolean;
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));

// In-memory ONLY OAuth access token cache (never written to localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export const initGoogleWorkspaceAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const signInWithGoogleWorkspace = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google access token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getWorkspaceAccessToken = (): string | null => cachedAccessToken;

export const clearWorkspaceAccessToken = () => {
  cachedAccessToken = null;
};

export const signOutGoogleWorkspace = async () => {
  await auth.signOut();
  cachedAccessToken = null;
};

class WorkspaceAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function isWorkspaceUnauthorizedError(err: unknown): boolean {
  return err instanceof WorkspaceAuthError && err.status === 401;
}

async function googleApiFetch(
  url: string,
  token: string,
  init: RequestInit = {}
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new WorkspaceAuthError(
      'Google session expired. Please sign in with Google again.',
      401
    );
  }
  if (!res.ok) {
    let detail = '';
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      detail = errBody?.error?.message || '';
    } catch {
      // ignore json parse error
    }
    throw new WorkspaceAuthError(
      detail || `Google API request failed (HTTP ${res.status}).`,
      res.status
    );
  }
  return res;
}

const HEADER_ROWS: Record<string, string[]> = {
  [DB_TABS.tickets]: [
    'ID',
    'Ticket No',
    'Origin',
    'Destination',
    'Origin Fac. Store',
    'Dest. Fac. Store',
    'Cartons',
    'Status',
    'Workflow Stage',
    'Driver',
    'Created By',
    'Created At',
    'Closed At',
    'Cancelled At',
    'Cancel Reason',
    'Remarks',
    'JSON',
  ],
  [DB_TABS.ticketLogs]: [
    'Log ID',
    'Ticket No',
    'Step',
    'Actor Role',
    'Actor Name',
    'Actor Emp ID',
    'Timestamp',
    'Note',
  ],
  [DB_TABS.notifications]: [
    'ID',
    'Ticket No',
    'Title',
    'Message',
    'Recipient Target',
    'Recipient Driver',
    'Created At',
    'Read',
    'JSON',
  ],
  [DB_TABS.meta]: ['Key', 'Value', 'Updated At'],
};

function safeJsonForCell(value: unknown): string {
  const str = JSON.stringify(value);
  // Google Sheets single cell limit is 50,000 characters
  return str.length <= 49000 ? str : '';
}

async function ensureAllTabsExist(token: string, spreadsheetId: string): Promise<void> {
  const metaRes = await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=sheets.properties.title`,
    token
  );
  const meta = (await metaRes.json()) as {
    sheets?: { properties?: { title?: string } }[];
  };
  const existingTitles = new Set(
    (meta.sheets || []).map((s) => s.properties?.title || '').filter(Boolean)
  );

  const requiredTitles = Object.values(DB_TABS);
  const missingTitles = requiredTitles.filter((t) => !existingTitles.has(t));

  if (missingTitles.length > 0) {
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTitles.map((title) => ({
            addSheet: {
              properties: {
                title,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );
  }
}

async function writeHeadersIfMissing(token: string, spreadsheetId: string): Promise<void> {
  const ranges = Object.values(DB_TABS).map((tab) => `${tab}!A1:Z1`);
  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const res = await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${query}`,
    token
  );
  const data = (await res.json()) as {
    valueRanges?: { range?: string; values?: string[][] }[];
  };

  const updates: { range: string; values: string[][] }[] = [];
  Object.values(DB_TABS).forEach((tab, idx) => {
    const existingRow = data.valueRanges?.[idx]?.values?.[0];
    if (!existingRow || existingRow.length === 0) {
      updates.push({
        range: `${tab}!A1`,
        values: [HEADER_ROWS[tab]],
      });
    }
  });

  if (updates.length > 0) {
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: updates,
        }),
      }
    );
  }
}

/**
 * Finds an existing 'database' spreadsheet in Google Drive or creates a new one
 * with operational tabs (Tickets, TicketLogs, Notifications, Meta).
 * Users and Stores remain in their own dedicated default Google Sheets.
 */
export async function findOrCreateDatabaseSpreadsheet(
  token: string,
  preferredId?: string
): Promise<DatabaseFileInfo> {
  // 1. Check saved preferred ID directly via Google Sheets API (no Drive API needed)
  if (preferredId && preferredId.trim()) {
    try {
      const checkRes = await googleApiFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          preferredId.trim()
        )}?fields=spreadsheetId,properties.title,spreadsheetUrl`,
        token
      );
      const info = (await checkRes.json()) as {
        spreadsheetId?: string;
        properties?: { title?: string };
        spreadsheetUrl?: string;
      };
      if (info.spreadsheetId) {
        await ensureAllTabsExist(token, info.spreadsheetId);
        await writeHeadersIfMissing(token, info.spreadsheetId);
        return {
          id: info.spreadsheetId,
          name: info.properties?.title || DATABASE_FILE_NAME,
          url:
            info.spreadsheetUrl ||
            `https://docs.google.com/spreadsheets/d/${info.spreadsheetId}/edit`,
          created: false,
        };
      }
    } catch (err) {
      if (isWorkspaceUnauthorizedError(err)) throw err;
      // File may have been deleted or inaccessible; continue to search/create
    }
  }

  // 2. Try searching Google Drive for an existing 'database' spreadsheet;
  //    if Drive API is disabled (403) in the Cloud project, skip cleanly and create via Sheets API
  try {
    const q = `name = '${DATABASE_FILE_NAME}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`;
    const searchRes = await googleApiFetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
        q
      )}&fields=files(id,name,webViewLink)&pageSize=5`,
      token
    );
    const searchData = (await searchRes.json()) as {
      files?: { id: string; name: string; webViewLink?: string }[];
    };
    const existing = searchData.files?.[0];
    if (existing?.id) {
      await ensureAllTabsExist(token, existing.id);
      await writeHeadersIfMissing(token, existing.id);
      return {
        id: existing.id,
        name: existing.name || DATABASE_FILE_NAME,
        url:
          existing.webViewLink ||
          `https://docs.google.com/spreadsheets/d/${existing.id}/edit`,
        created: false,
      };
    }
  } catch (err) {
    if (isWorkspaceUnauthorizedError(err)) throw err;
    // Ignore Drive API disabled / permission errors and fall through to Sheets API creation
  }

  // 3. Create new 'database' spreadsheet with all tabs
  const tabTitles = Object.values(DB_TABS);
  const createRes = await googleApiFetch(
    'https://sheets.googleapis.com/v4/spreadsheets',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: DATABASE_FILE_NAME },
        sheets: tabTitles.map((title) => ({
          properties: {
            title,
            gridProperties: { frozenRowCount: 1 },
          },
        })),
      }),
    }
  );
  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
  };

  // Write header rows immediately
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      created.spreadsheetId
    )}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: tabTitles.map((tab) => ({
          range: `${tab}!A1`,
          values: [HEADER_ROWS[tab]],
        })),
      }),
    }
  );

  return {
    id: created.spreadsheetId,
    name: DATABASE_FILE_NAME,
    url:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    created: true,
  };
}

/**
 * Saves operational app data (Tickets, TicketLogs, Notifications, Meta)
 * into the Google Drive 'database' spreadsheet.
 * Users and Store Contacts are managed in their own separate default Google Sheets.
 */
export async function saveAllDataToDatabaseSheet(
  token: string,
  spreadsheetId: string,
  snapshot: DatabaseSnapshot
): Promise<{ savedAt: string; logRowsCount: number }> {
  await ensureAllTabsExist(token, spreadsheetId);
  const nowIso = new Date().toISOString();

  const ticketRows = snapshot.tickets.map((tk) => [
    tk.id,
    tk.ticketNumber,
    tk.origin,
    tk.destination,
    tk.originFacilitatingStore || '',
    tk.destFacilitatingStore || '',
    String(tk.cartons ?? 0),
    tk.status,
    tk.workflowStage || 'ticket_raised',
    tk.assignedDriver || '',
    tk.createdBy || '',
    tk.createdAt || '',
    tk.closedAt || '',
    tk.cancelledAt || '',
    tk.cancelReason || '',
    tk.remarks || '',
    safeJsonForCell(tk),
  ]);

  const logRows: string[][] = [];
  snapshot.tickets.forEach((tk) => {
    (tk.stageLogs || []).forEach((log) => {
      logRows.push([
        log.id,
        tk.ticketNumber,
        log.step,
        log.actorRole,
        log.actorName,
        log.actorEmployeeId || '',
        log.timestamp,
        log.note || '',
      ]);
    });
  });

  const notifRows = snapshot.notifications.map((n) => [
    n.id,
    n.ticketNumber || '',
    n.title,
    n.message,
    n.recipientTarget || '',
    n.recipientDriver || '',
    n.createdAt || '',
    n.read ? 'true' : 'false',
    safeJsonForCell(n),
  ]);

  const metaRows = [
    ['schemaVersion', '2', nowIso],
    ['appName', 'Logistics Movement Portal', nowIso],
    ['lastSavedAt', nowIso, nowIso],
    ['ticketsCount', String(snapshot.tickets.length), nowIso],
    ['ticketLogsCount', String(logRows.length), nowIso],
    ['notificationsCount', String(snapshot.notifications.length), nowIso],
  ];

  // Clear previous rows safely before writing fresh snapshot (only operational tabs)
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchClear`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: Object.values(DB_TABS).map((tab) => `${tab}!A:Z`),
      }),
    }
  );

  // Batch write header + rows for operational tabs
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          {
            range: `${DB_TABS.tickets}!A1`,
            values: [HEADER_ROWS[DB_TABS.tickets], ...ticketRows],
          },
          {
            range: `${DB_TABS.ticketLogs}!A1`,
            values: [HEADER_ROWS[DB_TABS.ticketLogs], ...logRows],
          },
          {
            range: `${DB_TABS.notifications}!A1`,
            values: [HEADER_ROWS[DB_TABS.notifications], ...notifRows],
          },
          {
            range: `${DB_TABS.meta}!A1`,
            values: [HEADER_ROWS[DB_TABS.meta], ...metaRows],
          },
        ],
      }),
    }
  );

  return { savedAt: nowIso, logRowsCount: logRows.length };
}

function parseDatabaseTabRows(
  ticketRows: string[][],
  notifRows: string[][],
  metaRows: string[][]
): {
  tickets: unknown[];
  notifications: unknown[];
  lastSavedAt?: string;
} {
  // Tickets
  const tickets: unknown[] = [];
  ticketRows.forEach((row) => {
    const jsonCell = row[16];
    if (jsonCell) {
      try {
        tickets.push(JSON.parse(jsonCell));
        return;
      } catch {
        // fallback to columns below
      }
    }
    if (row[0] || row[1]) {
      tickets.push({
        id: row[0] || undefined,
        ticketNumber: row[1] || '',
        origin: row[2] || '',
        destination: row[3] || '',
        originFacilitatingStore: row[4] || undefined,
        useOriginFacilitating: Boolean(row[4]),
        destFacilitatingStore: row[5] || undefined,
        useDestFacilitating: Boolean(row[5]),
        store: row[4] || '',
        cartons: Number(row[6]) || 0,
        status: row[7] || 'pending',
        workflowStage: row[8] || 'ticket_raised',
        assignedDriver: row[9] || undefined,
        createdBy: row[10] || 'Admin',
        createdAt: row[11] || new Date().toISOString(),
        closedAt: row[12] || undefined,
        cancelledAt: row[13] || undefined,
        cancelReason: row[14] || undefined,
        remarks: row[15] || '',
      });
    }
  });

  // Notifications
  const notifications: unknown[] = [];
  notifRows.forEach((row) => {
    const jsonCell = row[8];
    if (jsonCell) {
      try {
        notifications.push(JSON.parse(jsonCell));
        return;
      } catch {
        // fallback
      }
    }
    if (row[0] || row[2]) {
      notifications.push({
        id: row[0] || `notif_${Math.random().toString(36).slice(2, 9)}`,
        ticketNumber: row[1] || undefined,
        title: row[2] || '',
        message: row[3] || '',
        recipientTarget: row[4] || undefined,
        recipientDriver: row[5] || undefined,
        createdAt: row[6] || '',
        read: String(row[7] || '').toLowerCase() === 'true',
      });
    }
  });

  // Meta
  const lastSavedRow = metaRows.find((r) => r[0] === 'lastSavedAt');

  return {
    tickets,
    notifications,
    lastSavedAt: lastSavedRow?.[1] || undefined,
  };
}

/**
 * Loads operational tabs (Tickets, Notifications, Meta) from a publicly shared "database" Google Sheet.
 * Users and Stores remain in their own dedicated default Google Sheets.
 */
export async function loadAllDataFromPublicDatabaseSheet(
  spreadsheetId: string
): Promise<{
  tickets: unknown[];
  notifications: unknown[];
  lastSavedAt?: string;
}> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) {
    throw new Error('Invalid database Google Sheet ID or URL.');
  }

  const fetchTabRows = async (tabName: string): Promise<string[][]> => {
    const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
      cleanId
    )}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(tabName)}&_t=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(
        `Could not read public "database" sheet tab "${tabName}" (HTTP ${res.status}). Make sure sharing is set to "Anyone with the link -> Viewer".`
      );
    }
    const text = await res.text();
    const trimmed = text.trim();
    if (!trimmed) return [];
    if (trimmed.toLowerCase().startsWith('<!doctype html') || text.includes('ServiceLogin')) {
      throw new Error(
        'The "database" Google Sheet is not publicly readable. Set Share -> "Anyone with the link" -> "Viewer".'
      );
    }
    const rows = parseCsvRows(text);
    if (rows.length === 0) return [];

    // Guard against Google gviz silently falling back to the 1st tab when a requested tab is missing
    const expectedHeaders = HEADER_ROWS[tabName] || [];
    const headerRow = rows[0].map((cell) => cell.trim().toLowerCase());
    if (expectedHeaders.length > 0) {
      const expFirst = expectedHeaders[0].toLowerCase();
      const expSecond = expectedHeaders[1]?.toLowerCase();
      const matchesFirst = headerRow[0] === expFirst;
      const matchesSecond = !expSecond || headerRow[1] === expSecond;
      if (!matchesFirst || !matchesSecond) {
        return [];
      }
    }

    return rows.length > 1 ? rows.slice(1) : [];
  };

  const [ticketRows, notifRows, metaRows] = await Promise.all([
    fetchTabRows(DB_TABS.tickets),
    fetchTabRows(DB_TABS.notifications),
    fetchTabRows(DB_TABS.meta),
  ]);

  return parseDatabaseTabRows(ticketRows, notifRows, metaRows);
}

/**
 * Loads operational tabs (Tickets, Notifications, Meta) from the Google Drive 'database' spreadsheet.
 * Prefers the full JSON column for exact fidelity, falling back to structured columns.
 */
export async function loadAllDataFromDatabaseSheet(
  token: string,
  spreadsheetId: string
): Promise<{
  tickets: unknown[];
  notifications: unknown[];
  lastSavedAt?: string;
}> {
  await ensureAllTabsExist(token, spreadsheetId);
  const ranges = Object.values(DB_TABS).map((tab) => `${tab}!A:Z`);
  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const res = await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${query}`,
    token
  );
  const data = (await res.json()) as {
    valueRanges?: { values?: string[][] }[];
  };

  const getTabRows = (tabIndex: number): string[][] => {
    const all = data.valueRanges?.[tabIndex]?.values || [];
    return all.length > 1 ? all.slice(1) : [];
  };

  // DB_TABS order: 0=Tickets, 1=TicketLogs, 2=Notifications, 3=Meta
  return parseDatabaseTabRows(getTabRows(0), getTabRows(2), getTabRows(3));
}
