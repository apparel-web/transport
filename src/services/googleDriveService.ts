import * as XLSX from 'xlsx';
import { MovementTicket, PortalUser, StoreItem, UserRole } from '../types';

/**
 * Static URL for your Store Contacts Google Sheet.
 * Once you paste your publicly shared Google Sheet link here,
 * the portal will always load Column F (Store Name) from this fixed file.
 */
export const STATIC_STORE_CONTACTS_URL = '';

/**
 * Static URL for your Users Google Sheet (or public users.xlsx converted to Google Sheets).
 * Once you share the link, we lock it here so Employee ID / Number lookups always stay synced.
 */
export const STATIC_USERS_SHEET_URL = '';

/**
 * 0-based column indexes in Store Contacts sheet:
 * A=0 (Store Status), C=2 (Brand Name), D=3 (Location), F=5 (Store Name), G=6 (Email ID), H=7 (Contact #).
 */
export const STORE_STATUS_COLUMN_INDEX = 0;
export const STORE_BRAND_COLUMN_INDEX = 2;
export const STORE_LOCATION_COLUMN_INDEX = 3;
export const STORE_NAME_COLUMN_INDEX = 5;
export const STORE_EMAIL_COLUMN_INDEX = 6;
export const STORE_MOBILE_COLUMN_INDEX = 7;

/**
 * Returns true if a Store Status value from Column A represents an active store.
 * Checks inactive/closed keywords BEFORE "active" because "inactive".includes("active") is true.
 */
export function isStoreStatusActive(status?: string): boolean {
  const clean = String(status ?? '').trim().toLowerCase();
  if (!clean) return true;
  if (
    clean.includes('inactive') ||
    clean.includes('in-active') ||
    clean.includes('not active') ||
    clean.includes('deactivat') ||
    clean.includes('closed') ||
    clean.includes('disable') ||
    clean.includes('suspend') ||
    clean.includes('terminat') ||
    clean === '0' ||
    clean === 'no' ||
    clean === 'false' ||
    clean === 'n'
  ) {
    return false;
  }
  return true;
}

export function getEffectiveStoreContactsUrl(overrideUrl?: string): string {
  return STATIC_STORE_CONTACTS_URL.trim() || (overrideUrl || '').trim();
}

export function getEffectiveUsersSheetUrl(overrideUrl?: string): string {
  return STATIC_USERS_SHEET_URL.trim() || (overrideUrl || '').trim();
}

export interface ParsedSheetTarget {
  kind: 'google_sheet' | 'published_csv' | 'drive_file' | 'invalid';
  sheetId?: string;
  gid?: string;
  csvUrl?: string;
  fallbackCsvUrl?: string;
  error?: string;
}

export interface MasterDataSyncResult {
  locations: string[];
  stores: StoreItem[];
  users: PortalUser[];
  userTypes: string[];
  skippedInactiveStoresCount?: number;
  warnings: string[];
  rawRowCount: number;
}

const VALID_ROLES: UserRole[] = ['admin', 'manager', 'operator', 'driver', 'store_manager'];

/**
 * Maps an arbitrary User Type label from users.xlsx to the portal's internal permission role.
 */
export function inferUserRoleFromLabel(rawLabel: string): UserRole {
  const rawRole = String(rawLabel || '').toLowerCase().trim();
  if (VALID_ROLES.includes(rawRole as UserRole)) {
    return rawRole as UserRole;
  }
  if (rawRole.includes('admin')) return 'admin';
  if (rawRole.includes('driver') || rawRole.includes('outsourced')) return 'driver';
  if (rawRole.includes('store')) return 'store_manager';
  if (rawRole.includes('manager')) return 'manager';
  return 'operator';
}

const PRIVILEGE_HEADER_NORMALIZED = new Set([
  'userprivileges',
  'userprivilege',
  'privileges',
  'privilege',
  'usertypes',
  'usertype',
  'accessrole',
  'accesslevel',
  'useraccess',
  'permissions',
  'permission',
  'role',
]);

/**
 * Extracts a User Privileges / User Type value from cached sheetDetails (for older synced records)
 * and strips the duplicate key so it isn't shown twice in Profile.
 */
export function extractPrivilegeFromSheetDetails(details?: Record<string, string>): {
  privilegeLabel?: string;
  cleanedDetails?: Record<string, string>;
} {
  if (!details) return {};
  let privilegeLabel: string | undefined;
  const cleanedEntries: [string, string][] = [];

  Object.entries(details).forEach(([key, val]) => {
    const cleanKey = String(key || '').trim();
    const cleanVal = String(val || '').trim();
    const norm = normalizeHeader(cleanKey);
    if (!cleanKey || !cleanVal) return;

    if (
      !privilegeLabel &&
      (PRIVILEGE_HEADER_NORMALIZED.has(norm) ||
        norm.includes('userprivilege') ||
        norm.includes('privilege'))
    ) {
      privilegeLabel = cleanVal;
      return;
    }
    cleanedEntries.push([cleanKey, cleanVal]);
  });

  return {
    ...(privilegeLabel ? { privilegeLabel } : {}),
    ...(cleanedEntries.length > 0 ? { cleanedDetails: Object.fromEntries(cleanedEntries) } : {}),
  };
}

/**
 * Safely validates and converts a user-provided Google Sheets / Drive / CSV URL
 * into a CORS-friendly CSV export URL. Only HTTPS Google / Drive domains are accepted.
 */
export function parseGoogleSheetUrl(rawUrl: string, tabName?: string): ParsedSheetTarget {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { kind: 'invalid', error: 'Please enter a Google Sheet or CSV link.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { kind: 'invalid', error: 'Invalid URL format. Please paste the full https:// link.' };
  }

  if (parsed.protocol !== 'https:') {
    return { kind: 'invalid', error: 'Only HTTPS links are allowed for security.' };
  }

  const host = parsed.hostname.toLowerCase();

  // Google Sheets URL: https://docs.google.com/spreadsheets/d/{ID}/...
  if (host === 'docs.google.com' && parsed.pathname.includes('/spreadsheets/d/')) {
    // Published to web CSV URL: /spreadsheets/d/e/{PUB_ID}/pub?output=csv
    if (parsed.pathname.includes('/spreadsheets/d/e/')) {
      const pubUrl = new URL(trimmed);
      if (pubUrl.pathname.endsWith('/pubhtml')) {
        pubUrl.pathname = pubUrl.pathname.replace(/\/pubhtml$/, '/pub');
      }
      if (!pubUrl.searchParams.has('output')) {
        pubUrl.searchParams.set('output', 'csv');
      }
      return { kind: 'published_csv', csvUrl: pubUrl.toString() };
    }

    const idMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (!idMatch) {
      return { kind: 'invalid', error: 'Could not extract Google Sheet ID from this URL.' };
    }
    const sheetId = idMatch[1];
    const hashGidMatch = parsed.hash.match(/gid=(\d+)/);
    const gid = parsed.searchParams.get('gid') || hashGidMatch?.[1];

    // If a specific tab name is provided, gviz lets us query it directly by name
    const cleanTab = tabName?.trim();
    const gidParam = gid ? `&gid=${encodeURIComponent(gid)}` : '';
    const gvizCsvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${
      cleanTab ? `&sheet=${encodeURIComponent(cleanTab)}` : gidParam
    }`;
    const exportCsvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}`;

    if (cleanTab) {
      return {
        kind: 'google_sheet',
        sheetId,
        gid: gid || undefined,
        csvUrl: gvizCsvUrl,
        fallbackCsvUrl: exportCsvUrl,
      };
    }

    // Prefer /export?format=csv so ALL rows (regardless of active filter or gviz type quirks) are fetched cleanly
    return {
      kind: 'google_sheet',
      sheetId,
      gid: gid || undefined,
      csvUrl: exportCsvUrl,
      fallbackCsvUrl: gvizCsvUrl,
    };
  }

  // Google Drive file link: https://drive.google.com/file/d/{ID}/view
  if (host === 'drive.google.com') {
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9-_]+)/);
    const fileId = fileMatch?.[1] || parsed.searchParams.get('id');
    if (!fileId) {
      return { kind: 'invalid', error: 'Could not find a Google Drive file ID in this URL.' };
    }
    return {
      kind: 'drive_file',
      sheetId: fileId,
      csvUrl: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`,
      error:
        'This is a raw Google Drive file link. For best results with Excel (.xlsx) files, open the file in Google Sheets (File → Save as Google Sheets), share it as "Anyone with the link can view", and paste the Google Sheets URL here.',
    };
  }

  return {
    kind: 'invalid',
    error: 'Please paste a public Google Sheets link (docs.google.com/spreadsheets/...) or Google Drive link (drive.google.com/...).',
  };
}

/**
 * Zero-dependency RFC-4180 CSV parser supporting UTF-8 (including Arabic),
 * BOM stripping, quoted commas, escaped quotes, and CRLF/LF newlines.
 */
export function parseCsvRows(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Returns true for sensitive or hidden HR columns (such as Legal Employee / Legal Employer / passwords)
 * that must never be displayed in the user's Profile.
 */
export function isExcludedUserProfileField(header: string): boolean {
  const norm = normalizeHeader(header);
  if (!norm) return true;
  if (
    norm.includes('legalemploy') ||
    norm.includes('legelemploy') ||
    norm.includes('legalentity') ||
    norm.includes('legalcompany') ||
    norm === 'legal'
  ) {
    return true;
  }
  if (
    norm === 'password' ||
    norm.includes('password') ||
    norm === 'pwd' ||
    norm === 'passcode' ||
    norm === 'pin'
  ) {
    return true;
  }
  return false;
}

/**
 * Filters a user's fetched Google Sheet key-value details to omit hidden columns
 * like Legal Employee / Legal Employer and empty values.
 */
export function filterVisibleSheetDetails(
  details?: Record<string, string>
): [string, string][] {
  if (!details) return [];
  return Object.entries(details).filter(([key, val]) => {
    const cleanKey = String(key || '').trim();
    const cleanVal = String(val || '').trim();
    return Boolean(cleanKey && cleanVal && !isExcludedUserProfileField(cleanKey));
  });
}

function findColumnIndexes(headers: string[], candidates: string[]): number[] {
  const normalizedHeaders = headers.map(normalizeHeader);
  const matches: number[] = [];
  normalizedHeaders.forEach((h, idx) => {
    if (!h) return;
    if (candidates.some((c) => h === c || h.includes(c))) {
      matches.push(idx);
    }
  });
  return matches;
}

function findFirstColumn(
  headers: string[],
  candidates: string[],
  options?: { excludeHidden?: boolean }
): number {
  const normalizedHeaders = headers.map(normalizeHeader);
  const isAllowed = (idx: number) => {
    const raw = headers[idx] || '';
    if (!normalizedHeaders[idx]) return false;
    if (options?.excludeHidden && isExcludedUserProfileField(raw)) return false;
    return true;
  };

  // Pass 1: exact header match in candidate priority order
  for (const candidate of candidates) {
    const idx = normalizedHeaders.findIndex((h, i) => isAllowed(i) && h === candidate);
    if (idx >= 0) return idx;
  }
  // Pass 2: substring match in candidate priority order
  for (const candidate of candidates) {
    const idx = normalizedHeaders.findIndex((h, i) => isAllowed(i) && h.includes(candidate));
    if (idx >= 0) return idx;
  }
  return -1;
}

function workbookBufferToRows(buffer: ArrayBuffer): string[][] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = wb.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });
  return rawRows
    .map((r) => (Array.isArray(r) ? r.map((cell) => String(cell ?? '').trim()) : []))
    .filter((r) => r.some((c) => c.length > 0));
}

async function fetchTableRows(url: string): Promise<string[][]> {
  const response = await fetch(url, {
    method: 'GET',
    mode: 'cors',
    credentials: 'omit',
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: Could not read the file. Make sure sharing is set to "Anyone with the link can view".`);
  }

  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Detect ZIP/XLSX binary signature ("PK\x03\x04") or legacy XLS ("D0 CF 11 E0")
  const isXlsx = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  const isXls =
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;

  if (isXlsx || isXls) {
    return workbookBufferToRows(buffer);
  }

  const text = new TextDecoder('utf-8').decode(bytes);
  const trimmed = text.trim();

  // Google returns an HTML login/access page when a sheet/file is not publicly shared
  if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.includes('accounts.google.com')) {
    throw new Error('This file is not publicly readable. Set Google Drive/Sheet sharing to "Anyone with the link can view", or upload the Excel/CSV file directly below.');
  }

  return parseCsvRows(text);
}

async function fetchRowsWithFallback(target: ParsedSheetTarget): Promise<string[][]> {
  if (!target.csvUrl) {
    throw new Error(target.error || 'No readable URL could be generated for this file.');
  }
  try {
    return await fetchTableRows(target.csvUrl);
  } catch (primaryErr) {
    if (target.fallbackCsvUrl) {
      try {
        return await fetchTableRows(target.fallbackCsvUrl);
      } catch {
        throw primaryErr;
      }
    }
    throw primaryErr;
  }
}

function detectUsersHeaderRowIndex(rows: string[][]): number {
  const maxScan = Math.min(rows.length, 6);
  let bestIdx = 0;
  let bestScore = -1;
  const keywords = [
    'employeeid',
    'employeenumber',
    'employeeno',
    'empno',
    'empid',
    'employeename',
    'fullname',
    'name',
    'designation',
    'jobtitle',
    'email',
    'mobile',
    'contact',
    'phone',
    'userprivileges',
    'userprivilege',
    'privileges',
    'usertype',
    'role',
    'location',
    'store',
  ];

  for (let i = 0; i < maxScan; i++) {
    const normCells = rows[i].map(normalizeHeader).filter(Boolean);
    const score = normCells.reduce((acc, cell) => {
      if (keywords.some((kw) => cell === kw)) return acc + 2;
      if (keywords.some((kw) => cell.includes(kw))) return acc + 1;
      return acc;
    }, 0);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function extractUsersFromRows(rows: string[][]): PortalUser[] {
  if (rows.length < 2) return [];
  const headerRowIdx = detectUsersHeaderRowIndex(rows);
  if (headerRowIdx >= rows.length - 1) return [];
  const headers = rows[headerRowIdx];
  const opts = { excludeHidden: true };

  const idIdx = findFirstColumn(
    headers,
    [
      'employeeid',
      'employeenumber',
      'employeeno',
      'empnumber',
      'empno',
      'empid',
      'employeecode',
      'empcode',
      'staffid',
      'staffno',
      'staffnumber',
      'userid',
      'idnumber',
    ],
    opts
  );
  const fallbackIdIdx = idIdx >= 0 ? idIdx : findFirstColumn(headers, ['id'], opts);
  const effectiveIdIdx =
    fallbackIdIdx >= 0 && !normalizeHeader(headers[fallbackIdIdx] || '').includes('email')
      ? fallbackIdIdx
      : -1;

  const nameIdx = findFirstColumn(
    headers,
    ['employeename', 'fullname', 'staffname', 'empname', 'displayname', 'name'],
    opts
  );
  const usernameIdx = findFirstColumn(headers, ['username', 'loginid', 'login'], opts);
  const emailIdx = findFirstColumn(
    headers,
    ['emailaddress', 'emailid', 'workemail', 'officialemail', 'email', 'mail'],
    opts
  );
  const mobileIdx = findFirstColumn(
    headers,
    [
      'contactnumber',
      'contactno',
      'mobilenumber',
      'mobileno',
      'phonenumber',
      'phoneno',
      'mobile',
      'phone',
      'whatsapp',
      'contact',
      'tel',
    ],
    opts
  );
  const jobIdx = findFirstColumn(
    headers,
    ['designation', 'jobtitle', 'position', 'job', 'title', 'grade'],
    opts
  );
  const roleIdx = findFirstColumn(
    headers,
    [
      'userprivileges',
      'userprivilege',
      'privileges',
      'privilege',
      'usertypes',
      'usertype',
      'accessrole',
      'accesslevel',
      'useraccess',
      'permissions',
      'permission',
      'role',
      'type',
    ],
    opts
  );
  const locationIdx = findFirstColumn(
    headers,
    ['storelocation', 'location', 'origin', 'mall', 'site', 'storename'],
    opts
  );
  const storeIdx = findFirstColumn(
    headers,
    ['facilitatingstore', 'store', 'branch', 'outlet'],
    opts
  );
  const activeIdx = findFirstColumn(headers, ['active', 'status', 'accountstatus'], opts);
  const vehicleNoIdx = findFirstColumn(headers, ['vehiclenumber', 'vehicleno', 'platenumber', 'plateno'], opts);
  const vehicleTypeIdx = findFirstColumn(headers, ['vehicletype'], opts);
  const licenseIdx = findFirstColumn(headers, ['licensenumber', 'licenseno', 'drivinglicense'], opts);

  if (effectiveIdIdx === -1 && nameIdx === -1) return [];

  const coreColIndexes = new Set<number>(
    [effectiveIdIdx, nameIdx, usernameIdx, emailIdx, mobileIdx, jobIdx, roleIdx, locationIdx, storeIdx, activeIdx].filter(
      (idx) => idx >= 0
    )
  );

  const users: PortalUser[] = [];
  const seenIds = new Set<string>();

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const rawId = effectiveIdIdx >= 0 ? (r[effectiveIdIdx] || '').trim() : '';
    const rawName = nameIdx >= 0 ? (r[nameIdx] || '').trim() : '';
    if (!rawId && !rawName) continue;

    const employeeId = rawId || `EMP_${i}`;
    const fullName = rawName || employeeId;
    if (!fullName || seenIds.has(employeeId.toLowerCase())) continue;
    seenIds.add(employeeId.toLowerCase());

    const exactUserType = roleIdx >= 0 ? (r[roleIdx] || '').trim() : '';
    const userType = inferUserRoleFromLabel(exactUserType);

    const activeRaw = (activeIdx >= 0 ? r[activeIdx] : 'true').toLowerCase().trim();
    const isActive = !['false', '0', 'no', 'inactive', 'disabled', 'terminated', 'resigned'].includes(
      activeRaw
    );

    // Capture all remaining non-empty columns from the Google Sheet, excluding Legal Employee / Legal Employer / passwords
    const sheetDetails: Record<string, string> = {};
    headers.forEach((rawHeader, colIdx) => {
      if (coreColIndexes.has(colIdx)) return;
      const header = (rawHeader || '').trim();
      if (!header || isExcludedUserProfileField(header)) return;
      const val = (r[colIdx] || '').trim();
      if (!val) return;
      sheetDetails[header] = val;
    });

    users.push({
      employeeId,
      username: (usernameIdx >= 0 && r[usernameIdx]) || employeeId,
      fullName,
      email: (emailIdx >= 0 && r[emailIdx]) || '',
      mobile: (mobileIdx >= 0 && r[mobileIdx]) || '',
      designation: (jobIdx >= 0 && r[jobIdx]) || 'Staff',
      userType,
      ...(exactUserType ? { userTypeLabel: exactUserType } : {}),
      ...(locationIdx >= 0 && r[locationIdx] ? { location: r[locationIdx] } : {}),
      ...(storeIdx >= 0 && r[storeIdx] ? { store: r[storeIdx] } : {}),
      ...(vehicleNoIdx >= 0 && r[vehicleNoIdx] ? { vehicleNumber: r[vehicleNoIdx] } : {}),
      ...(vehicleTypeIdx >= 0 && r[vehicleTypeIdx] ? { vehicleType: r[vehicleTypeIdx] } : {}),
      ...(licenseIdx >= 0 && r[licenseIdx] ? { licenseNumber: r[licenseIdx] } : {}),
      ...(Object.keys(sheetDetails).length > 0 ? { sheetDetails } : {}),
      isActive,
    });
  }

  return users;
}

/**
 * Fetches Store Names strictly from Column F (default) of the static/public
 * Store Contacts Google Sheet URL, plus optional Users tab/sheet.
 */
export async function syncMasterDataFromGoogleSheet(params: {
  publicSheetUrl?: string;
  locationsTab?: string;
  storesTab?: string;
  usersTab?: string;
  usersSheetUrl?: string;
  storeColumnMode?: 'column_f' | 'auto';
}): Promise<MasterDataSyncResult> {
  const warnings: string[] = [];
  const locationSet = new Set<string>();
  const storeMap = new Map<
    string,
    {
      name: string;
      brand?: string;
      storeLocation?: string;
      status?: string;
      email?: string;
      mobile?: string;
    }
  >();
  const canonicalLocations = new Map<string, string>();
  let skippedInactiveStoresCount = 0;
  let users: PortalUser[] = [];
  let rawRowCount = 0;

  const effectiveUrl = getEffectiveStoreContactsUrl(params.publicSheetUrl);
  const effectiveUsersUrl = getEffectiveUsersSheetUrl(params.usersSheetUrl);
  const mode = params.storeColumnMode || 'column_f';

  if (!effectiveUrl && !effectiveUsersUrl) {
    throw new Error('Please enter a Store Contacts or Users Google Sheet URL.');
  }

  // 1. Fetch Store Contacts sheet (if configured)
  if (effectiveUrl) {
    const mainTarget = parseGoogleSheetUrl(effectiveUrl, params.storesTab || params.locationsTab);
    if (mainTarget.kind === 'invalid' || !mainTarget.csvUrl) {
      if (!effectiveUsersUrl) {
        throw new Error(mainTarget.error || 'Store Contacts Google Sheet URL is not valid.');
      }
      warnings.push(mainTarget.error || 'Store Contacts Google Sheet URL is not valid.');
    } else {
      if (mainTarget.kind === 'drive_file' && mainTarget.error) {
        warnings.push(mainTarget.error);
      }

      const mainRows = await fetchRowsWithFallback(mainTarget);
      rawRowCount += Math.max(0, mainRows.length - 1);

      if (mainRows.length === 0) {
        warnings.push('The Store Contacts sheet appears to be empty.');
      } else if (mode === 'column_f') {
        const headerRow = mainRows[0];
        const headerValA = (headerRow[STORE_STATUS_COLUMN_INDEX] || '').trim();
        const headerValC = (headerRow[STORE_BRAND_COLUMN_INDEX] || '').trim();
        const headerValD = (headerRow[STORE_LOCATION_COLUMN_INDEX] || '').trim();
        const headerValF = (headerRow[STORE_NAME_COLUMN_INDEX] || '').trim();
        const headerPattern =
          /^(store\s*status|status|brand|brand\s*name|store|store\s*name|store\s*location|name|branch|outlet|location|facilitating)/i;
        const looksLikeHeader =
          headerPattern.test(headerValA) ||
          headerPattern.test(headerValC) ||
          headerPattern.test(headerValD) ||
          headerPattern.test(headerValF);
        const startRow = looksLikeHeader ? 1 : 0;

        // Detect exact columns when header row is present, falling back to A=0, C=2, D=3, F=5, G=6, H=7
        const statusColIdx = looksLikeHeader
          ? findFirstColumn(headerRow, ['storestatus', 'status'])
          : STORE_STATUS_COLUMN_INDEX;
        const brandColIdx = looksLikeHeader
          ? findFirstColumn(headerRow, ['brandname', 'brand'])
          : STORE_BRAND_COLUMN_INDEX;
        const locationColIdx = looksLikeHeader
          ? findFirstColumn(headerRow, ['storelocation', 'location'])
          : STORE_LOCATION_COLUMN_INDEX;
        const nameColIdx = looksLikeHeader
          ? findFirstColumn(headerRow, ['storename'])
          : STORE_NAME_COLUMN_INDEX;
        const emailColIdx = looksLikeHeader
          ? findFirstColumn(headerRow, ['emailid', 'emailaddress', 'email'])
          : STORE_EMAIL_COLUMN_INDEX;
        const mobileColIdx = looksLikeHeader
          ? findFirstColumn(headerRow, ['contact', 'contactno', 'contactnumber', 'mobilenumber', 'mobile', 'phone'])
          : STORE_MOBILE_COLUMN_INDEX;

        const effStatusIdx = statusColIdx >= 0 ? statusColIdx : STORE_STATUS_COLUMN_INDEX;
        const effBrandIdx = brandColIdx >= 0 ? brandColIdx : STORE_BRAND_COLUMN_INDEX;
        const effLocationIdx = locationColIdx >= 0 ? locationColIdx : STORE_LOCATION_COLUMN_INDEX;
        const effNameIdx = nameColIdx >= 0 ? nameColIdx : STORE_NAME_COLUMN_INDEX;
        const effEmailIdx = emailColIdx >= 0 ? emailColIdx : STORE_EMAIL_COLUMN_INDEX;
        const effMobileIdx = mobileColIdx >= 0 ? mobileColIdx : STORE_MOBILE_COLUMN_INDEX;

        let hasStoreRows = false;
        for (let i = startRow; i < mainRows.length; i++) {
          const row = mainRows[i];
          const status = (row[effStatusIdx] || '').trim();
          const brand = (row[effBrandIdx] || '').trim();
          const rawStoreLocation = (row[effLocationIdx] || '').trim();
          const colF = (row[effNameIdx] || '').trim();
          const val =
            colF ||
            (brand && rawStoreLocation
              ? `${brand} ${rawStoreLocation}`
              : rawStoreLocation || brand);
          if (!val) continue;

          // Exclude inactive / closed stores based on Store Status (Column A)
          if (!isStoreStatusActive(status)) {
            skippedInactiveStoresCount++;
            continue;
          }

          hasStoreRows = true;

          // Deduplicate location casing cleanly (e.g. "Mall of Oman" vs "Mall Of Oman")
          let storeLocation = rawStoreLocation;
          if (rawStoreLocation) {
            const locKey = rawStoreLocation.replace(/\s+/g, ' ').toLowerCase();
            if (!canonicalLocations.has(locKey)) {
              canonicalLocations.set(locKey, rawStoreLocation.replace(/\s+/g, ' '));
            }
            storeLocation = canonicalLocations.get(locKey) || rawStoreLocation;
          }

          locationSet.add(val);
          const mapKey = [val, storeLocation, brand]
            .map((part) => part.replace(/\s+/g, ' ').toLowerCase())
            .join('||');
          const existing = storeMap.get(mapKey) || { name: val };
          const email = (row[effEmailIdx] || '').trim();
          const mobile = (row[effMobileIdx] || '').trim();
          storeMap.set(mapKey, {
            name: val,
            brand: brand || existing.brand,
            storeLocation: storeLocation || existing.storeLocation,
            status: status || existing.status,
            email: email || existing.email,
            mobile: mobile || existing.mobile,
          });
        }

        if (!hasStoreRows) {
          warnings.push(
            `No active store rows found in Store Contacts sheet. Detected ${mainRows[0].length} column(s) in row 1. Expected: A = Store Status, C = Brand Name, D = Location, F = Store Name, G = Email ID, H = Contact #.`
          );
        }
      } else {
        const headers = mainRows[0];
        const locCols = findColumnIndexes(headers, [
          'origin',
          'finaldestination',
          'destination',
          'location',
          'from',
          'to',
          'source',
          'dest',
          'mall',
          'hub',
          'warehouse',
        ]);
        const storeCols = findColumnIndexes(headers, [
          'facilitatingstore',
          'facilatatingstore',
          'facilitingstore',
          'store',
          'branch',
          'outlet',
        ]);

        if (locCols.length === 0 && storeCols.length === 0) {
          if (headers.length === 1) {
            for (let i = 1; i < mainRows.length; i++) {
              const val = mainRows[i][0]?.trim();
              if (val) locationSet.add(val);
            }
            warnings.push('Single-column sheet detected: populated Origin / Destination list from Column A.');
          } else {
            warnings.push(
              `No matching headers found in main tab (${headers.join(', ')}). Expected columns like Origin, Final Destination, Facilitating Store, or Location.`
            );
          }
        } else {
          for (let i = 1; i < mainRows.length; i++) {
            const r = mainRows[i];
            for (const colIdx of locCols) {
              const val = r[colIdx]?.trim();
              if (val) locationSet.add(val);
            }
            for (const colIdx of storeCols) {
              const val = r[colIdx]?.trim();
              if (val && !storeMap.has(val.toLowerCase())) {
                storeMap.set(val.toLowerCase(), { name: val });
              }
            }
          }
        }
      }
    }
  }

  // 2. Users sheet URL (fixed STATIC_USERS_SHEET_URL, separate URL, or Users tab)
  const userSourceUrl =
    effectiveUsersUrl || (params.usersTab?.trim() ? effectiveUrl : '');
  if (userSourceUrl) {
    const userTarget = parseGoogleSheetUrl(
      userSourceUrl,
      effectiveUsersUrl ? undefined : params.usersTab
    );
    if (userTarget.kind === 'drive_file' && userTarget.error) {
      warnings.push(userTarget.error);
    }
    if (userTarget.csvUrl) {
      try {
        const userRows = await fetchRowsWithFallback(userTarget);
        rawRowCount += Math.max(0, userRows.length - 1);
        const parsedUsers = extractUsersFromRows(userRows);
        if (parsedUsers.length > 0) {
          users = parsedUsers;
        } else {
          warnings.push('Users sheet loaded, but no Employee ID / Number or Name columns were detected.');
        }
      } catch (err) {
        warnings.push(
          `Could not load Users source: ${err instanceof Error ? err.message : 'Unknown error'}`
        );
      }
    }
  }

  const stores: StoreItem[] = Array.from(storeMap.values()).map((info, idx) => ({
    id: `gs_s_${idx}`,
    name: info.name,
    ...(info.brand ? { brand: info.brand } : {}),
    ...(info.storeLocation ? { storeLocation: info.storeLocation } : {}),
    ...(info.status ? { status: info.status } : {}),
    ...(info.email ? { email: info.email } : {}),
    ...(info.mobile ? { mobile: info.mobile } : {}),
  }));

  const userTypeMap = new Map<string, string>();
  users.forEach((u) => {
    const label = u.userTypeLabel?.trim();
    if (label) {
      const key = label.toLowerCase();
      if (!userTypeMap.has(key)) userTypeMap.set(key, label);
    }
  });

  return {
    locations: Array.from(locationSet),
    stores,
    users,
    userTypes: Array.from(userTypeMap.values()),
    skippedInactiveStoresCount,
    warnings,
    rawRowCount,
  };
}

/**
 * Parses uploaded Excel (.xlsx/.xls) or .csv files downloaded from Google Drive
 * so Admin can store Store Contacts & Users directly into Firebase as a static database.
 */
export async function parseLocalMasterFiles(params: {
  storesFile?: File | null;
  usersFile?: File | null;
}): Promise<MasterDataSyncResult> {
  const warnings: string[] = [];
  const locationSet = new Set<string>();
  const storeMap = new Map<
    string,
    {
      name: string;
      brand?: string;
      storeLocation?: string;
      status?: string;
      email?: string;
      mobile?: string;
    }
  >();
  const canonicalLocations = new Map<string, string>();
  let skippedInactiveStoresCount = 0;
  let users: PortalUser[] = [];
  let rawRowCount = 0;

  const readFileRows = async (file: File): Promise<string[][]> => {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.csv')) {
      const text = await file.text();
      return parseCsvRows(text);
    }
    const buf = await file.arrayBuffer();
    return workbookBufferToRows(buf);
  };

  if (params.storesFile) {
    const mainRows = await readFileRows(params.storesFile);
    rawRowCount += Math.max(0, mainRows.length - 1);
    if (mainRows.length === 0) {
      warnings.push('Store Contacts file appears to be empty.');
    } else {
      const headerRow = mainRows[0];
      const headerValA = (headerRow[STORE_STATUS_COLUMN_INDEX] || '').trim();
      const headerValC = (headerRow[STORE_BRAND_COLUMN_INDEX] || '').trim();
      const headerValD = (headerRow[STORE_LOCATION_COLUMN_INDEX] || '').trim();
      const headerValF = (headerRow[STORE_NAME_COLUMN_INDEX] || '').trim();
      const headerPattern =
        /^(store\s*status|status|brand|brand\s*name|store|store\s*name|store\s*location|name|branch|outlet|location|facilitating)/i;
      const looksLikeHeader =
        headerPattern.test(headerValA) ||
        headerPattern.test(headerValC) ||
        headerPattern.test(headerValD) ||
        headerPattern.test(headerValF);
      const startRow = looksLikeHeader ? 1 : 0;

      const statusColIdx = looksLikeHeader
        ? findFirstColumn(headerRow, ['storestatus', 'status'])
        : STORE_STATUS_COLUMN_INDEX;
      const brandColIdx = looksLikeHeader
        ? findFirstColumn(headerRow, ['brandname', 'brand'])
        : STORE_BRAND_COLUMN_INDEX;
      const locationColIdx = looksLikeHeader
        ? findFirstColumn(headerRow, ['storelocation', 'location'])
        : STORE_LOCATION_COLUMN_INDEX;
      const nameColIdx = looksLikeHeader
        ? findFirstColumn(headerRow, ['storename'])
        : STORE_NAME_COLUMN_INDEX;
      const emailColIdx = looksLikeHeader
        ? findFirstColumn(headerRow, ['emailid', 'emailaddress', 'email'])
        : STORE_EMAIL_COLUMN_INDEX;
      const mobileColIdx = looksLikeHeader
        ? findFirstColumn(headerRow, ['contact', 'contactno', 'contactnumber', 'mobilenumber', 'mobile', 'phone'])
        : STORE_MOBILE_COLUMN_INDEX;

      const effStatusIdx = statusColIdx >= 0 ? statusColIdx : STORE_STATUS_COLUMN_INDEX;
      const effBrandIdx = brandColIdx >= 0 ? brandColIdx : STORE_BRAND_COLUMN_INDEX;
      const effLocationIdx = locationColIdx >= 0 ? locationColIdx : STORE_LOCATION_COLUMN_INDEX;
      const effNameIdx = nameColIdx >= 0 ? nameColIdx : STORE_NAME_COLUMN_INDEX;
      const effEmailIdx = emailColIdx >= 0 ? emailColIdx : STORE_EMAIL_COLUMN_INDEX;
      const effMobileIdx = mobileColIdx >= 0 ? mobileColIdx : STORE_MOBILE_COLUMN_INDEX;

      for (let i = startRow; i < mainRows.length; i++) {
        const row = mainRows[i];
        const status = (row[effStatusIdx] || '').trim();
        const brand = (row[effBrandIdx] || '').trim();
        const rawStoreLocation = (row[effLocationIdx] || '').trim();
        const colF = (row[effNameIdx] || '').trim();
        const val =
          colF ||
          (brand && rawStoreLocation ? `${brand} ${rawStoreLocation}` : rawStoreLocation || brand);
        if (!val) continue;
        if (!isStoreStatusActive(status)) {
          skippedInactiveStoresCount++;
          continue;
        }
        let storeLocation = rawStoreLocation;
        if (rawStoreLocation) {
          const locKey = rawStoreLocation.replace(/\s+/g, ' ').toLowerCase();
          if (!canonicalLocations.has(locKey)) {
            canonicalLocations.set(locKey, rawStoreLocation.replace(/\s+/g, ' '));
          }
          storeLocation = canonicalLocations.get(locKey) || rawStoreLocation;
        }
        locationSet.add(val);
        const mapKey = [val, storeLocation, brand]
          .map((part) => part.replace(/\s+/g, ' ').toLowerCase())
          .join('||');
        const existing = storeMap.get(mapKey) || { name: val };
        const email = (row[effEmailIdx] || '').trim();
        const mobile = (row[effMobileIdx] || '').trim();
        storeMap.set(mapKey, {
          name: val,
          brand: brand || existing.brand,
          storeLocation: storeLocation || existing.storeLocation,
          status: status || existing.status,
          email: email || existing.email,
          mobile: mobile || existing.mobile,
        });
      }
      if (storeMap.size === 0) {
        warnings.push('No active stores found in uploaded Store Contacts file.');
      }
    }
  }

  if (params.usersFile) {
    const userRows = await readFileRows(params.usersFile);
    rawRowCount += Math.max(0, userRows.length - 1);
    const parsedUsers = extractUsersFromRows(userRows);
    if (parsedUsers.length > 0) {
      users = parsedUsers;
    } else {
      warnings.push('Users file loaded, but no Employee ID / Number or Name columns were detected.');
    }
  }

  const stores: StoreItem[] = Array.from(storeMap.values()).map((info, idx) => ({
    id: `excel_u_${idx + 1}`,
    name: info.name,
    ...(info.brand ? { brand: info.brand } : {}),
    ...(info.storeLocation ? { storeLocation: info.storeLocation } : {}),
    ...(info.status ? { status: info.status } : {}),
    ...(info.email ? { email: info.email } : {}),
    ...(info.mobile ? { mobile: info.mobile } : {}),
  }));

  const userTypeMap = new Map<string, string>();
  users.forEach((u) => {
    const label = u.userTypeLabel?.trim();
    if (label) {
      const key = label.toLowerCase();
      if (!userTypeMap.has(key)) userTypeMap.set(key, label);
    }
  });

  return {
    locations: Array.from(locationSet),
    stores,
    users,
    userTypes: Array.from(userTypeMap.values()),
    skippedInactiveStoresCount,
    warnings,
    rawRowCount,
  };
}

/**
 * Optionally pushes a ticket to a user's Google Apps Script Web App endpoint.
 */
export async function pushTicketToAppsScript(webAppUrl: string, ticket: MovementTicket): Promise<void> {
  const trimmed = webAppUrl.trim();
  if (!trimmed.startsWith('https://script.google.com/')) {
    return;
  }
  await fetch(trimmed, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'upsert_ticket',
      ticket,
    }),
  });
}

export async function pushDatabaseSnapshotToAppsScript(
  webAppUrl: string,
  payload: {
    tickets: MovementTicket[];
    notifications: {
      id: string;
      ticketNumber?: string;
      title: string;
      message: string;
      recipientTarget?: string;
      recipientDriver?: string;
      createdAt?: string;
      read: boolean;
    }[];
  }
): Promise<void> {
  const trimmed = webAppUrl.trim();
  if (!trimmed.startsWith('https://script.google.com/')) {
    throw new Error('Invalid Google Apps Script Web App URL.');
  }
  const nowIso = new Date().toISOString();
  const safeJson = (val: unknown) => {
    const str = JSON.stringify(val);
    return str.length <= 49000 ? str : '';
  };

  const logRows: string[][] = [];
  payload.tickets.forEach((tk) => {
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

  await fetch(trimmed, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'sync_database',
      savedAt: nowIso,
      tickets: payload.tickets.map((tk) => [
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
        safeJson(tk),
      ]),
      ticketLogs: logRows,
      notifications: payload.notifications.map((n) => [
        n.id,
        n.ticketNumber || '',
        n.title,
        n.message,
        n.recipientTarget || '',
        n.recipientDriver || '',
        n.createdAt || '',
        n.read ? 'true' : 'false',
        safeJson(n),
      ]),
      meta: [
        ['schemaVersion', '2', nowIso],
        ['appName', 'Logistics Movement Portal', nowIso],
        ['lastSavedAt', nowIso, nowIso],
        ['ticketsCount', String(payload.tickets.length), nowIso],
        ['ticketLogsCount', String(logRows.length), nowIso],
        ['notificationsCount', String(payload.notifications.length), nowIso],
      ],
    }),
  });
}

export const APPS_SCRIPT_TEMPLATE = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  function writeTab(name, header, rows) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.clearContents();
    var all = [header].concat(rows || []);
    sh.getRange(1, 1, all.length, header.length).setValues(all);
  }
  if (data.action === 'sync_database') {
    writeTab('Tickets', ['ID','Ticket No','Origin','Destination','Origin Fac. Store','Dest. Fac. Store','Cartons','Status','Workflow Stage','Driver','Created By','Created At','Closed At','Cancelled At','Cancel Reason','Remarks','JSON'], data.tickets);
    writeTab('TicketLogs', ['Log ID','Ticket No','Step','Actor Role','Actor Name','Actor Emp ID','Timestamp','Note'], data.ticketLogs);
    writeTab('Notifications', ['ID','Ticket No','Title','Message','Recipient Target','Recipient Driver','Created At','Read','JSON'], data.notifications);
    writeTab('Meta', ['Key','Value','Updated At'], data.meta);
  } else if (data.ticket) {
    var sheet = ss.getSheetByName('Tickets') || ss.insertSheet('Tickets');
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['ID','Ticket No','Origin','Destination','Origin Fac. Store','Dest. Fac. Store','Cartons','Status','Workflow Stage','Driver','Created By','Created At','Closed At','Cancelled At','Cancel Reason','Remarks','JSON']);
    }
    var t = data.ticket;
    sheet.appendRow([t.id, t.ticketNumber, t.origin, t.destination, t.originFacilitatingStore || '', t.destFacilitatingStore || '', t.cartons, t.status, t.workflowStage || '', t.assignedDriver || '', t.createdBy || '', t.createdAt || '', t.closedAt || '', t.cancelledAt || '', t.cancelReason || '', t.remarks || '', JSON.stringify(t)]);
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}`;
