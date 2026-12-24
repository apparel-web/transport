import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  UserSession,
  Language,
  MovementTicket,
  PortalUser,
  LocationItem,
  StoreItem,
  NotificationItem,
  GoogleSheetsConfig,
  TicketStatus,
  UserRole,
  WorkflowStage,
  HandoverDetails,
  EmployeeInfo,
  TicketTaskKey,
  TicketTaskConfirmations,
  TicketLogEntry,
  NotificationRecipientTarget,
} from './types';
import {
  canSessionConfirmTask,
  canSessionCancelTicket,
  canSessionReopenTicket,
  getTicketFacStores,
} from './services/workflowTasks';
import {
  syncMasterDataFromGoogleSheet,
  parseLocalMasterFiles,
  MasterDataSyncResult,
  getEffectiveStoreContactsUrl,
  getEffectiveUsersSheetUrl,
  filterVisibleSheetDetails,
  extractPrivilegeFromSheetDetails,
  inferUserRoleFromLabel,
  isStoreStatusActive,
} from './services/googleDriveService';
import {
  applyStoredPasswordsToUsers,
  applyStoredContactsToUsers,
  normalizeEmpNumber,
  savePermanentPassword,
  clearStoredPassword,
  generateSalt,
  hashPasswordWithSalt,
  saveUserContactOverride,
} from './services/authService';
import {
  testFirestoreConnection,
  subscribeTickets,
  subscribeNotifications,
  saveTicketToFirestore,
  patchTicketInFirestore,
  deleteTicketFromFirestore,
  saveNotificationsBatchToFirestore,
  markNotificationReadInFirestore,
  markAllNotificationsReadInFirestore,
  deleteNotificationFromFirestore,
  saveMasterBundleToFirestore,
  saveLocationsOnlyToFirestore,
  saveUsersRosterPackedToFirestore,
  fetchMasterDataIfChanged,
  saveUserCredentialPasswordToFirestore,
  patchUserCredentialContactInFirestore,
  deleteUserCredentialFromFirestore,
  LocalMasterVersions,
} from './services/firebaseDb';
import { LoginScreen } from './components/LoginScreen';
import { ForcePasswordResetScreen } from './components/ForcePasswordResetScreen';
import { PortalHeader, PortalTab } from './components/PortalHeader';
import { DashboardView } from './components/DashboardView';
import { NewTicketView } from './components/NewTicketView';
import { TrackTicketView } from './components/TrackTicketView';
import { AdminTicketsView } from './components/AdminTicketsView';
import { ManageUsersView } from './components/ManageUsersView';
import { ReportsView } from './components/ReportsView';
import { LocationsView } from './components/LocationsView';
import { GoogleSheetsView } from './components/GoogleSheetsView';
import { NotificationsView, isNotificationForUser } from './components/NotificationsView';
import { SettingsModal } from './components/SettingsModal';
import {
  EXCEL_DEFAULT_USERS,
  EXCEL_DEFAULT_STORES,
  EXCEL_DEFAULT_LOCATIONS,
} from './data/defaultRoster';

const ADMIN_ONLY_TABS: PortalTab[] = ['admin_tickets', 'manage_users', 'reports', 'locations', 'sheets'];

const INITIAL_LOCATIONS: string[] = Array.from(
  new Set([
    ...EXCEL_DEFAULT_LOCATIONS,
    'Muscat Central Warehouse',
    'Salalah Port Hub',
    'Sohar Industrial Zone',
    'Sur',
    'Nizwa',
  ])
);

const DEFAULT_STORES: StoreItem[] = EXCEL_DEFAULT_STORES;

const DEFAULT_DRIVERS: PortalUser[] = [
  {
    employeeId: '159428',
    username: '159428',
    fullName: 'Hatem Al Harrasi',
    email: 'hatim@transport.com',
    mobile: '+968 9444 5555',
    designation: 'Driver',
    userType: 'driver',
    userTypeLabel: 'Driver',
    isActive: true,
  },
  {
    employeeId: '113958',
    username: '113958',
    fullName: 'Abdul Awadh Ali Al Busaidi',
    email: 'abdulaziz@transport.com',
    mobile: '+968 9333 4444',
    designation: 'Driver - Light Vehicle',
    userType: 'driver',
    userTypeLabel: 'Driver',
    isActive: true,
  },
  {
    employeeId: '94024488',
    username: '94024488',
    fullName: 'Qadeer Malik',
    email: 'qadeer@transport.com',
    mobile: '+968 9402 4488',
    designation: 'Outsourced Driver + Vehicle',
    userType: 'driver',
    userTypeLabel: 'Outsourced Driver',
    isActive: true,
  },
];

const INITIAL_USERS: PortalUser[] = EXCEL_DEFAULT_USERS;

const LEGACY_DATA_PURGE_KEY = 'logistics_purged_old_tickets_v1';
const MASTER_VERSIONS_KEY = 'logistics_master_versions_v1';

// Run one-time cleanup of old cached demo/localStorage tickets & notifications
function purgeOldLocalTicketsOnce() {
  try {
    if (!localStorage.getItem(LEGACY_DATA_PURGE_KEY)) {
      localStorage.removeItem('logistics_tickets');
      localStorage.removeItem('logistics_notifications');
      localStorage.setItem(LEGACY_DATA_PURGE_KEY, '1');
    }
  } catch {
    // ignore storage errors
  }
}

const DEFAULT_SHEETS_CONFIG: GoogleSheetsConfig = {
  publicSheetUrl: '',
  locationsTab: '',
  storesTab: '',
  usersTab: '',
  usersSheetUrl: '',
  storeColumnMode: 'column_f',
  webAppUrl: '',
  databaseAutoSync: true,
  isConnected: false,
};

function safeReadStorage<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
}

function extractName(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && 'name' in value) {
    const name = (value as { name: unknown }).name;
    if (typeof name === 'string') return name.trim();
  }
  return '';
}

function normalizeLocations(raw: unknown): string[] {
  if (!Array.isArray(raw)) return INITIAL_LOCATIONS;
  const normalized = raw.map(extractName).filter((name): name is string => name.length > 0);
  if (normalized.length === 0) return INITIAL_LOCATIONS;
  if (normalized.length <= 15 && normalized.includes('Muscat Central Warehouse')) {
    return INITIAL_LOCATIONS;
  }
  return Array.from(new Set(normalized));
}

function normalizeStores(raw: unknown): StoreItem[] {
  if (!Array.isArray(raw)) return DEFAULT_STORES;
  const normalized = raw
    .map((entry, idx): StoreItem | null => {
      if (typeof entry === 'string' && entry.trim()) {
        return { id: `s_${idx}`, name: entry.trim() };
      }
      if (entry && typeof entry === 'object') {
        const obj = entry as {
          id?: unknown;
          name?: unknown;
          brand?: unknown;
          storeLocation?: unknown;
          status?: unknown;
          code?: unknown;
          email?: unknown;
          mobile?: unknown;
        };
        const name = extractName(obj.name);
        if (!name) return null;
        const status = typeof obj.status === 'string' ? obj.status.trim() : '';
        if (!isStoreStatusActive(status)) return null;
        return {
          id: typeof obj.id === 'string' && obj.id ? obj.id : `s_${idx}`,
          name,
          ...(typeof obj.brand === 'string' && obj.brand.trim() ? { brand: obj.brand.trim() } : {}),
          ...(typeof obj.storeLocation === 'string' && obj.storeLocation.trim()
            ? { storeLocation: obj.storeLocation.trim() }
            : {}),
          ...(status ? { status } : {}),
          ...(typeof obj.code === 'string' ? { code: obj.code } : {}),
          ...(typeof obj.email === 'string' && obj.email ? { email: obj.email } : {}),
          ...(typeof obj.mobile === 'string' && obj.mobile ? { mobile: obj.mobile } : {}),
        };
      }
      return null;
    })
    .filter((item): item is StoreItem => item !== null);
  if (normalized.length === 0) return DEFAULT_STORES;
  if (
    normalized.length <= 15 &&
    normalized.some((s) => s.name === 'Store #101 - Main Retail')
  ) {
    return DEFAULT_STORES;
  }
  return normalized;
}

function sanitizeSheetDetails(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const entries = filterVisibleSheetDetails(raw as Record<string, string>);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function normalizeUsers(raw: unknown): PortalUser[] {
  if (!Array.isArray(raw)) return INITIAL_USERS;
  const normalized = raw
    .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object'))
    .map((u) => {
      const employeeId = String(u.employeeId ?? '');
      const location = extractName(u.location);
      const store = extractName(u.store);
      const rawSheetDetails = sanitizeSheetDetails(u.sheetDetails);
      const { privilegeLabel, cleanedDetails: sheetDetails } =
        extractPrivilegeFromSheetDetails(rawSheetDetails);
      const resolvedLabel =
        privilegeLabel ||
        (typeof u.userTypeLabel === 'string' && u.userTypeLabel.trim()
          ? u.userTypeLabel.trim()
          : undefined);
      const resolvedRole: UserRole = privilegeLabel
        ? inferUserRoleFromLabel(privilegeLabel)
        : ((typeof u.userType === 'string' ? u.userType : 'operator') as UserRole);
      return {
        employeeId,
        username: typeof u.username === 'string' && u.username ? u.username : employeeId,
        fullName: typeof u.fullName === 'string' ? u.fullName : '',
        email: typeof u.email === 'string' ? u.email : '',
        mobile: typeof u.mobile === 'string' ? u.mobile : '',
        designation: typeof u.designation === 'string' ? u.designation : 'Logistics Operator',
        userType: resolvedRole,
        ...(resolvedLabel ? { userTypeLabel: resolvedLabel } : {}),
        ...(location ? { location } : {}),
        ...(store ? { store } : {}),
        ...(typeof u.vehicleNumber === 'string' ? { vehicleNumber: u.vehicleNumber } : {}),
        ...(typeof u.vehicleType === 'string' ? { vehicleType: u.vehicleType } : {}),
        ...(typeof u.licenseNumber === 'string' ? { licenseNumber: u.licenseNumber } : {}),
        ...(typeof u.notes === 'string' ? { notes: u.notes } : {}),
        ...(typeof u.password === 'string' ? { password: u.password } : {}),
        ...(typeof u.passwordChanged === 'boolean' ? { passwordChanged: u.passwordChanged } : {}),
        ...(typeof u.passwordUpdatedAt === 'string'
          ? { passwordUpdatedAt: u.passwordUpdatedAt }
          : {}),
        ...(sheetDetails ? { sheetDetails } : {}),
        isActive: typeof u.isActive === 'boolean' ? u.isActive : true,
      };
    })
    .filter((u) => u.employeeId.length > 0);

  if (normalized.length === 0) {
    return applyStoredContactsToUsers(applyStoredPasswordsToUsers(INITIAL_USERS));
  }

  // Restore full Excel names for core drivers if previously saved under old short nicknames
  const migrated = normalized.map((u) => {
    const key = normalizeEmpNumber(u.employeeId);
    if (key === '159428' && u.fullName === 'Hattim') {
      return { ...u, fullName: 'Hatem Al Harrasi', username: '159428' };
    }
    if (key === '113958' && u.fullName === 'Abdul Aziz') {
      return { ...u, fullName: 'Abdul Awadh Ali Al Busaidi', username: '113958' };
    }
    if (key === '94024488' && u.fullName === 'Qadeer') {
      return { ...u, fullName: 'Qadeer Malik', username: '94024488' };
    }
    return u;
  });

  // If existing list is only the old small demo seed (<= 10 users), merge in the full 683-employee Excel roster
  if (migrated.length <= 10) {
    const customById = new Map<string, PortalUser>();
    migrated.forEach((u) => customById.set(normalizeEmpNumber(u.employeeId), u));
    const mergedFromExcel = EXCEL_DEFAULT_USERS.map((baseUser) => {
      const override = customById.get(normalizeEmpNumber(baseUser.employeeId));
      if (!override) return baseUser;
      customById.delete(normalizeEmpNumber(baseUser.employeeId));
      return {
        ...baseUser,
        ...override,
        email: override.email || baseUser.email,
        mobile: override.mobile || baseUser.mobile,
      };
    });
    const combined = [...mergedFromExcel, ...Array.from(customById.values())];
    return applyStoredContactsToUsers(applyStoredPasswordsToUsers(combined));
  }

  const existingIds = new Set(migrated.map((u) => normalizeEmpNumber(u.employeeId)));
  const missingDrivers = DEFAULT_DRIVERS.filter(
    (d) => !existingIds.has(normalizeEmpNumber(d.employeeId))
  );
  const combined = missingDrivers.length > 0 ? [...migrated, ...missingDrivers] : migrated;
  return applyStoredContactsToUsers(applyStoredPasswordsToUsers(combined));
}

function normalizeTickets(raw: unknown): MovementTicket[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((tk): tk is Record<string, unknown> => Boolean(tk && typeof tk === 'object'))
    .map((tk, idx) => ({
      id: typeof tk.id === 'string' && tk.id ? tk.id : `tk_${idx}`,
      ticketNumber: typeof tk.ticketNumber === 'string' ? tk.ticketNumber : `MVT-${1000 + idx}`,
      origin: extractName(tk.origin),
      destination: extractName(tk.destination),
      ...(typeof tk.useFacilitatingStore === 'boolean'
        ? { useFacilitatingStore: tk.useFacilitatingStore }
        : {}),
      ...(typeof tk.useOriginFacilitating === 'boolean'
        ? { useOriginFacilitating: tk.useOriginFacilitating }
        : {}),
      ...(typeof tk.originFacilitatingStore === 'string'
        ? { originFacilitatingStore: tk.originFacilitatingStore }
        : {}),
      ...(typeof tk.originFacilitatingContactMobile === 'string'
        ? { originFacilitatingContactMobile: tk.originFacilitatingContactMobile }
        : {}),
      ...(typeof tk.originFacilitatingContactEmail === 'string'
        ? { originFacilitatingContactEmail: tk.originFacilitatingContactEmail }
        : {}),
      ...(typeof tk.useDestFacilitating === 'boolean'
        ? { useDestFacilitating: tk.useDestFacilitating }
        : {}),
      ...(typeof tk.destFacilitatingStore === 'string'
        ? { destFacilitatingStore: tk.destFacilitatingStore }
        : {}),
      ...(typeof tk.destFacilitatingContactMobile === 'string'
        ? { destFacilitatingContactMobile: tk.destFacilitatingContactMobile }
        : {}),
      ...(typeof tk.destFacilitatingContactEmail === 'string'
        ? { destFacilitatingContactEmail: tk.destFacilitatingContactEmail }
        : {}),
      ...(tk.originHandover && typeof tk.originHandover === 'object'
        ? { originHandover: tk.originHandover as HandoverDetails }
        : {}),
      ...(tk.destHandover && typeof tk.destHandover === 'object'
        ? { destHandover: tk.destHandover as HandoverDetails }
        : {}),
      store: extractName(tk.store),
      cartons: Number(tk.cartons) || 0,
      properlyPacked: tk.properlyPacked === true || tk.properlyPacked === 'Yes',
      properlyMarked: tk.properlyMarked === true || tk.properlyMarked === 'Yes',
      remarks: typeof tk.remarks === 'string' ? tk.remarks : '',
      status: (typeof tk.status === 'string' ? tk.status : 'pending') as TicketStatus,
      ...(typeof tk.workflowStage === 'string'
        ? {
            workflowStage: (tk.workflowStage === 'handed_over_to_facilitating'
              ? 'handed_over_by_facilitating_to_driver'
              : tk.workflowStage) as WorkflowStage,
          }
        : {}),
      ...(typeof tk.closedAt === 'string' ? { closedAt: tk.closedAt } : {}),
      ...(typeof tk.cancelledAt === 'string' ? { cancelledAt: tk.cancelledAt } : {}),
      ...(typeof tk.cancelledBy === 'string' ? { cancelledBy: tk.cancelledBy } : {}),
      ...(typeof tk.cancelReason === 'string' ? { cancelReason: tk.cancelReason } : {}),
      ...(typeof tk.previousStatus === 'string'
        ? { previousStatus: tk.previousStatus as TicketStatus }
        : {}),
      ...(typeof tk.previousWorkflowStage === 'string'
        ? {
            previousWorkflowStage: (tk.previousWorkflowStage === 'handed_over_to_facilitating'
              ? 'handed_over_by_facilitating_to_driver'
              : tk.previousWorkflowStage) as WorkflowStage,
          }
        : {}),
      createdAt: typeof tk.createdAt === 'string' ? tk.createdAt : new Date().toISOString(),
      createdBy: typeof tk.createdBy === 'string' ? tk.createdBy : 'Admin',
      ...(typeof tk.createdByEmployeeId === 'string'
        ? { createdByEmployeeId: tk.createdByEmployeeId }
        : {}),
      ...(typeof tk.createdByDesignation === 'string'
        ? { createdByDesignation: tk.createdByDesignation }
        : {}),
      ...(typeof tk.createdByMobile === 'string'
        ? { createdByMobile: tk.createdByMobile }
        : {}),
      ...(tk.originEmployee && typeof tk.originEmployee === 'object'
        ? { originEmployee: tk.originEmployee as EmployeeInfo }
        : {}),
      ...(tk.destinationEmployee && typeof tk.destinationEmployee === 'object'
        ? { destinationEmployee: tk.destinationEmployee as EmployeeInfo }
        : {}),
      ...(typeof tk.contactEmail === 'string' ? { contactEmail: tk.contactEmail } : {}),
      ...(typeof tk.contactMobile === 'string' ? { contactMobile: tk.contactMobile } : {}),
      ...(typeof tk.originContactMobile === 'string' ? { originContactMobile: tk.originContactMobile } : {}),
      ...(typeof tk.originContactEmail === 'string' ? { originContactEmail: tk.originContactEmail } : {}),
      ...(typeof tk.destinationContactMobile === 'string' ? { destinationContactMobile: tk.destinationContactMobile } : {}),
      ...(typeof tk.destinationContactEmail === 'string' ? { destinationContactEmail: tk.destinationContactEmail } : {}),
      ...(typeof tk.storeContactMobile === 'string' ? { storeContactMobile: tk.storeContactMobile } : {}),
      ...(typeof tk.storeContactEmail === 'string' ? { storeContactEmail: tk.storeContactEmail } : {}),
      ...(typeof tk.assignedDriver === 'string' ? { assignedDriver: tk.assignedDriver } : {}),
      ...(typeof tk.assignedDriverEmployeeId === 'string'
        ? { assignedDriverEmployeeId: tk.assignedDriverEmployeeId }
        : {}),
      ...(tk.taskConfirmations && typeof tk.taskConfirmations === 'object'
        ? { taskConfirmations: tk.taskConfirmations as TicketTaskConfirmations }
        : {}),
      ...(Array.isArray(tk.stageLogs)
        ? { stageLogs: tk.stageLogs as TicketLogEntry[] }
        : {}),
    }));
}

function normalizeSession(raw: unknown): UserSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const location = extractName(s.location);
  const store = extractName(s.store);
  const rawSheetDetails = sanitizeSheetDetails(s.sheetDetails);
  const { privilegeLabel, cleanedDetails: sheetDetails } =
    extractPrivilegeFromSheetDetails(rawSheetDetails);
  const resolvedLabel =
    privilegeLabel ||
    (typeof s.userTypeLabel === 'string' && s.userTypeLabel.trim()
      ? s.userTypeLabel.trim()
      : undefined);
  const resolvedRole: UserRole = privilegeLabel
    ? inferUserRoleFromLabel(privilegeLabel)
    : ((typeof s.role === 'string' ? s.role : 'admin') as UserRole);
  return {
    employeeId: typeof s.employeeId === 'string' ? s.employeeId : '118485',
    username: typeof s.username === 'string' ? s.username : 'admin',
    fullName: typeof s.fullName === 'string' ? s.fullName : 'Chiragkumar Pankajkumar Joshi',
    email: typeof s.email === 'string' ? s.email : 'admin@transport.com',
    mobile: typeof s.mobile === 'string' ? s.mobile : '+968 9111 2222',
    designation: typeof s.designation === 'string' ? s.designation : 'Executive - Logistics',
    role: resolvedRole,
    ...(resolvedLabel ? { userTypeLabel: resolvedLabel } : {}),
    ...(location ? { location } : {}),
    ...(store ? { store } : {}),
    ...(typeof s.password === 'string' ? { password: s.password } : {}),
    ...(sheetDetails ? { sheetDetails } : {}),
    ...(typeof s.mustResetPassword === 'boolean'
      ? { mustResetPassword: s.mustResetPassword }
      : {}),
  };
}

function normalizeSheetsConfig(raw: unknown): GoogleSheetsConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_SHEETS_CONFIG;
  const cfg = raw as Partial<GoogleSheetsConfig>;
  return {
    publicSheetUrl: typeof cfg.publicSheetUrl === 'string' ? cfg.publicSheetUrl : '',
    locationsTab: typeof cfg.locationsTab === 'string' ? cfg.locationsTab : '',
    storesTab: typeof cfg.storesTab === 'string' ? cfg.storesTab : '',
    usersTab: typeof cfg.usersTab === 'string' ? cfg.usersTab : '',
    usersSheetUrl: typeof cfg.usersSheetUrl === 'string' ? cfg.usersSheetUrl : '',
    storeColumnMode: cfg.storeColumnMode === 'auto' ? 'auto' : 'column_f',
    webAppUrl: typeof cfg.webAppUrl === 'string' ? cfg.webAppUrl : '',
    isConnected: Boolean(cfg.isConnected || cfg.publicSheetUrl || cfg.usersSheetUrl),
    ...(typeof cfg.lastSynced === 'string' ? { lastSynced: cfg.lastSynced } : {}),
    ...(typeof cfg.lastSyncSummary === 'string' ? { lastSyncSummary: cfg.lastSyncSummary } : {}),
  };
}

export default function App() {
  const [session, setSession] = useState<UserSession | null>(() => {
    const saved = localStorage.getItem('logistics_session');
    if (!saved) return null;
    return normalizeSession(safeReadStorage<unknown>('logistics_session', null));
  });

  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('logistics_lang') as Language;
    return saved === 'ar' ? 'ar' : 'en';
  });

  const [activeTab, setActiveTab] = useState<PortalTab>('dashboard');
  const [focusedTicket, setFocusedTicket] = useState<{
    ticketNumber: string;
    nonce: number;
  } | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [copiedTicketToast, setCopiedTicketToast] = useState<string | null>(null);
  const [firebaseErrorMessage, setFirebaseErrorMessage] = useState('');

  const [sheetsConfig, setSheetsConfig] = useState<GoogleSheetsConfig>(() => {
    purgeOldLocalTicketsOnce();
    return normalizeSheetsConfig(safeReadStorage<unknown>('logistics_sheets', DEFAULT_SHEETS_CONFIG));
  });

  // Live data comes strictly from Firebase Firestore (no stale localStorage tickets/notifications)
  const [tickets, setTickets] = useState<MovementTicket[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [users, setUsers] = useState<PortalUser[]>(() =>
    normalizeUsers(safeReadStorage<unknown>('logistics_users', INITIAL_USERS))
  );

  const [userTypes, setUserTypes] = useState<string[]>(() => {
    const saved = safeReadStorage<unknown>('logistics_user_types', []);
    if (!Array.isArray(saved)) return [];
    return saved.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  });

  const [locations, setLocations] = useState<string[]>(() =>
    normalizeLocations(safeReadStorage<unknown>('logistics_locations', INITIAL_LOCATIONS))
  );

  const [stores, setStores] = useState<StoreItem[]>(() =>
    normalizeStores(safeReadStorage<unknown>('logistics_stores', DEFAULT_STORES))
  );

  // Sync non-ticket local preferences
  useEffect(() => {
    if (session) {
      localStorage.setItem('logistics_session', JSON.stringify(session));
    } else {
      localStorage.removeItem('logistics_session');
    }
  }, [session]);

  useEffect(() => {
    localStorage.setItem('logistics_lang', lang);
    document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    document.documentElement.setAttribute('lang', lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem('logistics_users', JSON.stringify(users));
  }, [users]);

  useEffect(() => {
    localStorage.setItem('logistics_user_types', JSON.stringify(userTypes));
  }, [userTypes]);

  useEffect(() => {
    localStorage.setItem('logistics_locations', JSON.stringify(locations));
  }, [locations]);

  useEffect(() => {
    localStorage.setItem('logistics_stores', JSON.stringify(stores));
  }, [stores]);

  useEffect(() => {
    localStorage.setItem('logistics_sheets', JSON.stringify(sheetsConfig));
  }, [sheetsConfig]);

  // Enforce admin-only tab protection and block drivers from raising new tickets
  useEffect(() => {
    if (!session) return;
    if (session.role !== 'admin' && ADMIN_ONLY_TABS.includes(activeTab)) {
      setActiveTab('dashboard');
    } else if (session.role === 'driver' && activeTab === 'new_ticket') {
      setActiveTab('dashboard');
    }
  }, [session, activeTab]);

  // Global right-click to copy any Ticket Number (MVT-XXXX) anywhere in the app
  useEffect(() => {
    let timerId: number | undefined;
    const copyText = (text: string) => {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).catch(() => {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        });
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedTicketToast(text);
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setCopiedTicketToast(null), 1800);
    };

    const handleContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('input, textarea, select')) return;

      const tagged = target.closest('[data-ticket-number]') as HTMLElement | null;
      if (tagged) {
        const tkNo = tagged.getAttribute('data-ticket-number')?.trim();
        if (tkNo) {
          event.preventDefault();
          copyText(tkNo);
          return;
        }
      }

      const rawText = (target.textContent || '').trim();
      if (rawText.length <= 45) {
        const match = rawText.match(/\bMVT-\d+\b/i);
        if (match) {
          event.preventDefault();
          copyText(match[0].toUpperCase());
        }
      }
    };

    document.addEventListener('contextmenu', handleContextMenu);
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
      if (timerId) window.clearTimeout(timerId);
    };
  }, []);

  const reportFirebaseError = useCallback((err: unknown) => {
    const raw = err instanceof Error ? err.message : String(err);
    let friendly = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error) friendly = parsed.error;
    } catch {
      // keep raw message
    }
    setFirebaseErrorMessage(`Database error: ${friendly}`);
  }, []);

  const applyMasterSyncResult = useCallback(
    async (
      result: MasterDataSyncResult,
      options?: {
        publicSheetUrl?: string;
        usersSheetUrl?: string;
        storesTab?: string;
        usersTab?: string;
        skipCloudSave?: boolean;
        awaitCloudSave?: boolean;
      }
    ) => {
      if (result.locations.length > 0) {
        setLocations(result.locations);
      }
      if (result.stores.length > 0) {
        setStores(result.stores);
      }

      let combinedUsers: PortalUser[] = [];
      if (result.users.length > 0) {
        const incomingIds = new Set(result.users.map((u) => normalizeEmpNumber(u.employeeId)));
        const keptDrivers = DEFAULT_DRIVERS.filter(
          (d) => !incomingIds.has(normalizeEmpNumber(d.employeeId))
        );
        combinedUsers = applyStoredContactsToUsers(
          applyStoredPasswordsToUsers([...result.users, ...keptDrivers])
        );
        setUsers(combinedUsers);
        if (result.userTypes.length > 0) {
          setUserTypes(result.userTypes);
        }
      }

      const lastSynced = new Date().toLocaleString();
      setSheetsConfig((prev) => ({
        ...prev,
        publicSheetUrl: options?.publicSheetUrl ?? prev.publicSheetUrl,
        locationsTab: '',
        storesTab: options?.storesTab ?? prev.storesTab ?? '',
        usersTab: options?.usersTab ?? prev.usersTab ?? '',
        usersSheetUrl: options?.usersSheetUrl ?? prev.usersSheetUrl,
        storeColumnMode: 'column_f',
        isConnected: true,
        lastSynced,
        lastSyncSummary:
          `${result.stores.length} active stores` +
          (result.skippedInactiveStoresCount
            ? ` (${result.skippedInactiveStoresCount} inactive hidden)`
            : '') +
          ` · ${result.users.length} users`,
        lastError: undefined,
      }));

      // Share master URLs & packed caches in Firebase so all devices load them automatically in 1-4 reads
      if (!options?.skipCloudSave) {
        const savePromise = saveMasterBundleToFirestore({
          stores: result.stores.length > 0 ? result.stores : undefined,
          locations: result.locations.length > 0 ? result.locations : undefined,
          users: combinedUsers.length > 0 ? combinedUsers : undefined,
          sheetSettings:
            options?.publicSheetUrl !== undefined || options?.usersSheetUrl !== undefined
              ? {
                  publicSheetUrl: options?.publicSheetUrl || '',
                  usersSheetUrl: options?.usersSheetUrl || '',
                  storesTab: options?.storesTab || '',
                  usersTab: options?.usersTab || '',
                }
              : undefined,
        })
          .then((meta) => {
            const prevVer = safeReadStorage<LocalMasterVersions>(MASTER_VERSIONS_KEY, {});
            localStorage.setItem(
              MASTER_VERSIONS_KEY,
              JSON.stringify({
                storesUpdatedAt: meta.storesUpdatedAt || prevVer.storesUpdatedAt,
                locationsUpdatedAt: meta.locationsUpdatedAt || prevVer.locationsUpdatedAt,
                usersUpdatedAt: meta.usersUpdatedAt || prevVer.usersUpdatedAt,
              })
            );
          })
          .catch(reportFirebaseError);

        if (options?.awaitCloudSave) {
          await savePromise;
        }
      }

      return {
        locationsCount: result.locations.length,
        storesCount: result.stores.length,
        usersCount: result.users.length,
        skippedInactiveStoresCount: result.skippedInactiveStoresCount || 0,
        warnings: result.warnings,
      };
    },
    [reportFirebaseError]
  );

  const handleSyncPublicSheet = useCallback(
    async (params: {
      publicSheetUrl: string;
      locationsTab?: string;
      storesTab?: string;
      usersTab?: string;
      usersSheetUrl?: string;
      storeColumnMode?: 'column_f' | 'auto';
      skipCloudSave?: boolean;
    }) => {
      const result = await syncMasterDataFromGoogleSheet({
        ...params,
        storeColumnMode: params.storeColumnMode || 'column_f',
      });
      return applyMasterSyncResult(result, {
        publicSheetUrl: params.publicSheetUrl || '',
        usersSheetUrl: params.usersSheetUrl || '',
        storesTab: params.storesTab || '',
        usersTab: params.usersTab || '',
        skipCloudSave: params.skipCloudSave,
      });
    },
    [applyMasterSyncResult]
  );

  const handleImportMasterFiles = useCallback(
    async (params: { storesFile?: File | null; usersFile?: File | null }) => {
      const result = await parseLocalMasterFiles(params);
      return applyMasterSyncResult(result, { awaitCloudSave: true });
    },
    [applyMasterSyncResult]
  );

  // Startup Firebase Firestore connection test + bounded real-time listeners + 1-read master manifest check
  useEffect(() => {
    localStorage.removeItem('logistics_tickets');
    localStorage.removeItem('logistics_notifications');

    testFirestoreConnection().catch(() => {});

    const unsubTickets = subscribeTickets((liveTickets) => {
      setTickets(normalizeTickets(liveTickets));
      setFirebaseErrorMessage('');
    }, reportFirebaseError);

    const unsubNotifs = subscribeNotifications((liveNotifs) => {
      setNotifications(liveNotifs);
      setFirebaseErrorMessage('');
    }, reportFirebaseError);

    const localVersions = safeReadStorage<LocalMasterVersions>(MASTER_VERSIONS_KEY, {});
    fetchMasterDataIfChanged(localVersions)
      .then((res) => {
        if (res.meta) {
          const targetUrl = getEffectiveStoreContactsUrl(res.meta.publicSheetUrl);
          const usersUrl = getEffectiveUsersSheetUrl(res.meta.usersSheetUrl);
          if (targetUrl || usersUrl) {
            setSheetsConfig((prev) => ({
              ...prev,
              publicSheetUrl: targetUrl || prev.publicSheetUrl,
              usersSheetUrl: usersUrl || prev.usersSheetUrl,
              storesTab: res.meta?.storesTab ?? prev.storesTab,
              usersTab: res.meta?.usersTab ?? prev.usersTab,
              isConnected: true,
            }));
          }

          if (res.stores && res.stores.length > 0) setStores(normalizeStores(res.stores));
          if (res.locations && res.locations.length > 0) setLocations(normalizeLocations(res.locations));

          const metaStoresCount = Number(res.meta.storesCount ?? 0);
          const hasOnlySmallStoreSeed =
            !res.meta.publicSheetUrl &&
            (!res.meta.storesUpdatedAt ||
              (metaStoresCount > 0 && metaStoresCount <= 15) ||
              (res.stores !== undefined && res.stores.length <= 15));

          const metaUsersCount = Number(res.meta.usersCount ?? 0);
          const hasOnlySmallSeed =
            !res.meta.usersSheetUrl &&
            (!res.meta.usersUpdatedAt ||
              (metaUsersCount > 0 && metaUsersCount <= 10) ||
              (res.users !== undefined && res.users.length <= 10));

          if (hasOnlySmallSeed || hasOnlySmallStoreSeed) {
            const upgradedUsers = hasOnlySmallSeed
              ? normalizeUsers(res.users && res.users.length > 0 ? res.users : users)
              : res.users && res.users.length > 0
                ? normalizeUsers(res.users)
                : undefined;
            if (upgradedUsers) setUsers(upgradedUsers);
            if (hasOnlySmallStoreSeed) {
              setStores(EXCEL_DEFAULT_STORES);
              setLocations(INITIAL_LOCATIONS);
            }
            saveMasterBundleToFirestore({
              stores: hasOnlySmallStoreSeed ? EXCEL_DEFAULT_STORES : undefined,
              locations: hasOnlySmallStoreSeed ? INITIAL_LOCATIONS : undefined,
              users: hasOnlySmallSeed ? upgradedUsers : undefined,
            })
              .then((upgradedMeta) => {
                localStorage.setItem(
                  MASTER_VERSIONS_KEY,
                  JSON.stringify({
                    storesUpdatedAt:
                      upgradedMeta.storesUpdatedAt ||
                      res.meta?.storesUpdatedAt ||
                      localVersions.storesUpdatedAt,
                    locationsUpdatedAt:
                      upgradedMeta.locationsUpdatedAt ||
                      res.meta?.locationsUpdatedAt ||
                      localVersions.locationsUpdatedAt,
                    usersUpdatedAt:
                      upgradedMeta.usersUpdatedAt ||
                      res.meta?.usersUpdatedAt ||
                      localVersions.usersUpdatedAt,
                  })
                );
              })
              .catch(() => {});
          } else if (res.users && res.users.length > 0) {
            setUsers(normalizeUsers(res.users));
          }

          const needsRepack = !res.meta.usersUpdatedAt && (res.stores || res.locations);
          if (needsRepack && !hasOnlySmallSeed && !hasOnlySmallStoreSeed) {
            saveMasterBundleToFirestore({
              stores: res.stores && res.stores.length > 0 ? normalizeStores(res.stores) : undefined,
              locations: res.locations && res.locations.length > 0 ? normalizeLocations(res.locations) : undefined,
              sheetSettings: {
                publicSheetUrl: res.meta.publicSheetUrl || '',
                usersSheetUrl: res.meta.usersSheetUrl || '',
                storesTab: res.meta.storesTab || '',
                usersTab: res.meta.usersTab || '',
              },
            })
              .then((packedMeta) => {
                localStorage.setItem(
                  MASTER_VERSIONS_KEY,
                  JSON.stringify({
                    storesUpdatedAt: packedMeta.storesUpdatedAt,
                    locationsUpdatedAt: packedMeta.locationsUpdatedAt,
                    usersUpdatedAt: packedMeta.usersUpdatedAt || localVersions.usersUpdatedAt,
                  })
                );
              })
              .catch(() => {});
          } else if (!hasOnlySmallSeed && !hasOnlySmallStoreSeed) {
            localStorage.setItem(
              MASTER_VERSIONS_KEY,
              JSON.stringify({
                storesUpdatedAt: res.meta.storesUpdatedAt || localVersions.storesUpdatedAt,
                locationsUpdatedAt: res.meta.locationsUpdatedAt || localVersions.locationsUpdatedAt,
                usersUpdatedAt: res.meta.usersUpdatedAt || localVersions.usersUpdatedAt,
              })
            );
          }
        } else {
          // Brand-new Firestore database: seed users, stores, locations once so any GitHub Pages device loads them automatically
          const targetUrl = getEffectiveStoreContactsUrl(sheetsConfig.publicSheetUrl);
          const usersUrl = getEffectiveUsersSheetUrl(sheetsConfig.usersSheetUrl);
          if (targetUrl || usersUrl) {
            handleSyncPublicSheet({
              publicSheetUrl: targetUrl,
              storesTab: sheetsConfig.storesTab || undefined,
              usersTab: sheetsConfig.usersTab || undefined,
              usersSheetUrl: usersUrl || undefined,
              storeColumnMode: 'column_f',
            }).catch(() => {});
          } else {
            saveMasterBundleToFirestore({
              stores,
              locations,
              users,
            })
              .then((seededMeta) => {
                localStorage.setItem(
                  MASTER_VERSIONS_KEY,
                  JSON.stringify({
                    storesUpdatedAt: seededMeta.storesUpdatedAt,
                    locationsUpdatedAt: seededMeta.locationsUpdatedAt,
                    usersUpdatedAt: seededMeta.usersUpdatedAt,
                  })
                );
              })
              .catch(() => {});
          }
        }
      })
      .catch(reportFirebaseError);

    return () => {
      unsubTickets();
      unsubNotifs();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drivers = useMemo(
    () => users.filter((u) => u.userType === 'driver' && u.isActive),
    [users]
  );

  const locationItems: LocationItem[] = useMemo(
    () => locations.map((loc, idx) => ({ id: `loc_${idx}`, name: loc })),
    [locations]
  );

  const handleToggleLang = () => {
    setLang((prev) => (prev === 'en' ? 'ar' : 'en'));
  };

  const buildShortStageNotif = (
    tk: MovementTicket,
    stage: WorkflowStage
  ): { title: string; message: string } => {
    const destFac = tk.useDestFacilitating ? tk.destFacilitatingStore : undefined;
    const driver = tk.assignedDriver || 'Driver';
    switch (stage) {
      case 'handed_over_to_origin_facilitating':
        return {
          title: 'Handed Over to Fac. Store',
          message: 'Next: Admin to assign driver',
        };
      case 'driver_assigned':
        return {
          title: `Driver Assigned - ${driver}`,
          message: tk.useOriginFacilitating && tk.originFacilitatingStore
            ? `Next: Handover to ${driver} (${tk.originFacilitatingStore})`
            : `Next: ${driver} to collect from ${tk.origin}`,
        };
      case 'handed_over_by_facilitating_to_driver':
        return {
          title: `Given to Driver - ${driver}`,
          message: `Next: ${driver} to confirm collection`,
        };
      case 'collected_by_driver':
        return {
          title: `Collected by Driver - ${driver}`,
          message: `Next: Deliver to ${destFac || tk.destination}`,
        };
      case 'dropoff_facilitating':
        return {
          title: 'Dropped at Dest. Fac. Store',
          message: `Next: Drop-off for POD (${tk.destination})`,
        };
      case 'pod_pending':
        return {
          title: `Ready for POD - ${tk.destination}`,
          message: `Next: ${tk.destination} to complete POD & close`,
        };
      case 'closed':
        return {
          title: 'Ticket Closed - POD Complete',
          message: 'No further action needed.',
        };
      default:
        return {
          title: `New Ticket - ${tk.origin} → ${tk.destination}`,
          message:
            tk.useOriginFacilitating && tk.originFacilitatingStore
              ? `Next: Handover to ${tk.originFacilitatingStore}`
              : 'Next: Admin to assign driver',
        };
    }
  };

  const makeNotif = (
    tk: MovementTicket,
    title: string,
    message: string,
    recipientTarget: NotificationRecipientTarget,
    extra?: Partial<NotificationItem>
  ): NotificationItem => {
    const { originFac, destFac } = getTicketFacStores(tk);
    return {
      id: 'notif_' + Math.random().toString(36).slice(2, 11),
      ticketId: tk.id,
      ticketNumber: tk.ticketNumber,
      title,
      message,
      recipientTarget,
      recipientLocation: tk.origin,
      recipientDestination: tk.destination,
      ...(originFac ? { recipientOriginFacStore: originFac } : {}),
      ...(destFac ? { recipientDestFacStore: destFac } : {}),
      ...(originFac || destFac ? { recipientStore: originFac || destFac } : {}),
      ...(tk.assignedDriver ? { recipientDriver: tk.assignedDriver } : {}),
      ...(tk.assignedDriverEmployeeId
        ? { recipientDriverEmployeeId: tk.assignedDriverEmployeeId }
        : {}),
      ...(tk.createdByEmployeeId ? { recipientEmployeeId: tk.createdByEmployeeId } : {}),
      ...(tk.createdBy ? { recipientUserName: tk.createdBy } : {}),
      createdAt: new Date().toLocaleString(),
      read: false,
      ...extra,
    };
  };

  const markTicketAdminNotifsRead = (ticketId: string) => {
    const unreadAdminIds = notifications
      .filter((n) => !n.read && n.ticketId === ticketId && n.recipientTarget === 'admin')
      .map((n) => n.id);
    if (unreadAdminIds.length === 0) return;
    const idSet = new Set(unreadAdminIds);
    setNotifications((prev) =>
      prev.map((n) => (idSet.has(n.id) ? { ...n, read: true } : n))
    );
    markAllNotificationsReadInFirestore(unreadAdminIds).catch(reportFirebaseError);
  };

  const appendStageLog = (
    tk: MovementTicket,
    step: string,
    actorRole: string,
    actorName: string,
    actorEmployeeId?: string,
    timestamp?: string,
    note?: string
  ): TicketLogEntry[] => {
    const existing = tk.stageLogs && tk.stageLogs.length > 0 ? tk.stageLogs : [];
    const entry: TicketLogEntry = {
      id: 'log_' + Math.random().toString(36).slice(2, 11),
      step,
      actorRole,
      actorName,
      ...(actorEmployeeId ? { actorEmployeeId } : {}),
      timestamp: timestamp || new Date().toISOString(),
      ...(note && note.trim() ? { note: note.trim() } : {}),
    };
    return [...existing, entry];
  };

  const handleCreateTicket = (
    ticketData: Omit<MovementTicket, 'id' | 'ticketNumber' | 'createdAt' | 'status'>
  ): MovementTicket => {
    const ticketNumber = `MVT-${Math.floor(1000 + Math.random() * 9000)}`;
    const nowIso = new Date().toISOString();
    const creatorName = ticketData.createdBy || session?.fullName || 'Origin Store';
    const creatorEmpId = ticketData.createdByEmployeeId || session?.employeeId;
    const newTk: MovementTicket = {
      id: 'tk_' + Math.random().toString(36).slice(2, 11),
      ticketNumber,
      ...ticketData,
      createdByEmployeeId: creatorEmpId,
      createdByDesignation: ticketData.createdByDesignation || session?.designation,
      createdByMobile: ticketData.createdByMobile || session?.mobile,
      workflowStage: ticketData.workflowStage || 'ticket_raised',
      status: 'pending',
      createdAt: nowIso,
      stageLogs: [
        {
          id: 'log_' + Math.random().toString(36).slice(2, 11),
          step: `Ticket Raised (${ticketData.origin} → ${ticketData.destination})`,
          actorRole: 'Origin Store',
          actorName: creatorName,
          ...(creatorEmpId ? { actorEmployeeId: creatorEmpId } : {}),
          timestamp: nowIso,
          ...(ticketData.remarks ? { note: ticketData.remarks } : {}),
        },
      ],
    };
    setTickets((prev) => [newTk, ...prev]);

    const { originFac, destFac } = getTicketFacStores(newTk);
    const createdNotifs: NotificationItem[] = [];

    // 1. Notify Admin immediately (single action alert)
    createdNotifs.push(
      makeNotif(
        newTk,
        `New Ticket - ${newTk.origin} → ${newTk.destination}`,
        originFac
          ? `Action: Assign driver (via ${originFac})`
          : 'Action: Assign driver',
        'admin'
      )
    );

    // 2. Notify Origin Facilitating Store (if involved)
    if (originFac) {
      createdNotifs.push(
        makeNotif(
          newTk,
          `New Ticket - ${newTk.origin} → ${newTk.destination}`,
          newTk.originHandover
            ? `Handover recorded at ${originFac} — awaiting driver pickup`
            : `Action: Confirm goods received at ${originFac}`,
          'origin_fac',
          { recipientStore: originFac, recipientOriginFacStore: originFac }
        )
      );
    }

    // 3. Notify Destination Facilitating Store (if involved)
    if (destFac) {
      createdNotifs.push(
        makeNotif(
          newTk,
          `New Ticket - ${newTk.origin} → ${newTk.destination}`,
          `Incoming shipment via ${destFac}`,
          'dest_fac',
          { recipientStore: destFac, recipientDestFacStore: destFac }
        )
      );
    }

    // 4. Always notify Final Destination Store
    createdNotifs.push(
      makeNotif(
        newTk,
        `New Ticket - ${newTk.origin} → ${newTk.destination}`,
        destFac
          ? `Incoming movement via ${destFac}`
          : 'Incoming movement request raised',
        'destination'
      )
    );

    setNotifications((prev) => [...createdNotifs, ...prev]);
    saveTicketToFirestore(newTk).catch(reportFirebaseError);
    saveNotificationsBatchToFirestore(createdNotifs).catch(reportFirebaseError);

    return newTk;
  };

  const stageToStatus = (stage: WorkflowStage): TicketStatus => {
    if (stage === 'ticket_raised' || stage === 'handed_over_to_origin_facilitating') {
      return 'pending';
    }
    if (stage === 'driver_assigned') return 'approved';
    if (stage === 'closed') return 'completed';
    return 'in_progress';
  };

  const handleUpdateWorkflowStage = (id: string, stage: WorkflowStage) => {
    // Only Admin can override workflow task order
    if (session && session.role !== 'admin') return;
    const tk = tickets.find((item) => item.id === id);
    if (!tk || tk.status === 'cancelled') return;

    const status = stageToStatus(stage);
    const nowIso = new Date().toISOString();
    const closedAt = stage === 'closed' ? nowIso : undefined;
    const shortNotif = buildShortStageNotif({ ...tk, workflowStage: stage, status }, stage);
    const updated: MovementTicket = {
      ...tk,
      workflowStage: stage,
      status,
      ...(closedAt ? { closedAt } : {}),
      stageLogs: appendStageLog(
        tk,
        stage === 'closed'
          ? 'Delivery Completed (Closed by Admin)'
          : `Stage Updated: ${shortNotif.title}`,
        'Admin',
        session?.fullName || 'Admin',
        session?.employeeId,
        nowIso
      ),
    };

    setTickets((prev) => prev.map((item) => (item.id === id ? updated : item)));

    if (stage === 'closed') {
      markTicketAdminNotifsRead(id);
    }

    const target: NotificationRecipientTarget = 'all_involved';
    const updNotif = makeNotif(
      updated,
      stage === 'closed' ? 'Delivery Completed' : shortNotif.title,
      stage === 'closed'
        ? `Movement completed: ${updated.origin} → ${updated.destination}`
        : shortNotif.message,
      target
    );
    setNotifications((n) => [updNotif, ...n]);
    patchTicketInFirestore(
      id,
      {
        workflowStage: stage,
        status,
        ...(closedAt ? { closedAt } : {}),
        stageLogs: updated.stageLogs,
      },
      [],
      updated
    ).catch(reportFirebaseError);
    saveNotificationsBatchToFirestore([updNotif]).catch(reportFirebaseError);
  };

  const handleAssignDriver = (id: string, driverName: string) => {
    // Only Admin can assign a driver
    if (session && session.role !== 'admin') return;
    const tk = tickets.find((item) => item.id === id);
    if (!tk || tk.status === 'cancelled') return;

    const matchedDriver = driverName
      ? users.find(
          (u) =>
            u.fullName.trim().toLowerCase() === driverName.trim().toLowerCase() &&
            u.userType === 'driver'
        ) ||
        users.find((u) => u.fullName.trim().toLowerCase() === driverName.trim().toLowerCase())
      : undefined;

    const currentStage = tk.workflowStage || 'ticket_raised';
    const shouldAdvance = Boolean(
      driverName &&
        (currentStage === 'ticket_raised' ||
          currentStage === 'handed_over_to_origin_facilitating')
    );

    const updated: MovementTicket = {
      ...tk,
      assignedDriver: driverName || undefined,
      assignedDriverEmployeeId: matchedDriver?.employeeId || undefined,
      ...(shouldAdvance ? { workflowStage: 'driver_assigned', status: 'approved' } : {}),
      ...(driverName
        ? {
            stageLogs: appendStageLog(
              tk,
              `Driver Assigned (${driverName})`,
              'Admin',
              session?.fullName || 'Admin',
              session?.employeeId
            ),
          }
        : {}),
    };

    setTickets((prev) => prev.map((item) => (item.id === id ? updated : item)));

    patchTicketInFirestore(
      id,
      {
        ...(driverName ? { assignedDriver: driverName } : {}),
        ...(matchedDriver?.employeeId ? { assignedDriverEmployeeId: matchedDriver.employeeId } : {}),
        ...(shouldAdvance ? { workflowStage: 'driver_assigned', status: 'approved' } : {}),
        ...(updated.stageLogs ? { stageLogs: updated.stageLogs } : {}),
      },
      driverName
        ? matchedDriver?.employeeId
          ? []
          : ['assignedDriverEmployeeId']
        : ['assignedDriver', 'assignedDriverEmployeeId'],
      updated
    ).catch(reportFirebaseError);

    if (!driverName) return;

    // Clear Admin's "Assign driver" action alert now that driver is assigned
    markTicketAdminNotifsRead(id);

    const { originFac, destFac } = getTicketFacStores(updated);
    const assignNotifs: NotificationItem[] = [
      // Notify assigned driver (confirm goods received task is now open)
      makeNotif(
        updated,
        `Driver Assigned - ${driverName}`,
        `Action: Collect & confirm goods received from ${originFac || updated.origin}`,
        'driver',
        {
          recipientDriver: driverName,
          recipientDriverEmployeeId: matchedDriver?.employeeId,
        }
      ),
      // Notify origin store or origin facilitating store (confirm goods collected task is now open)
      makeNotif(
        updated,
        `Driver Assigned - ${driverName}`,
        `Action: Confirm goods collected by driver (${driverName})`,
        originFac ? 'origin_fac' : 'origin'
      ),
      // Notify final destination store
      makeNotif(
        updated,
        `Driver Assigned - ${driverName}`,
        `Driver assigned for incoming shipment from ${updated.origin}`,
        'destination'
      ),
    ];

    if (destFac) {
      assignNotifs.push(
        makeNotif(
          updated,
          `Driver Assigned - ${driverName}`,
          `Driver assigned to deliver to ${destFac}`,
          'dest_fac'
        )
      );
    }

    setNotifications((n) => [...assignNotifs, ...n]);
    saveNotificationsBatchToFirestore(assignNotifs).catch(reportFirebaseError);
  };

  const handleConfirmTask = (ticketId: string, taskKey: TicketTaskKey, note: string) => {
    const tk = tickets.find((item) => item.id === ticketId);
    if (!tk || !session) return;

    // Resolve the freshest role/details so strict task ownership check is exact
    const matchedUser = users.find(
      (u) => normalizeEmpNumber(u.employeeId) === normalizeEmpNumber(session.employeeId)
    );
    const actorSession: UserSession = {
      ...session,
      fullName: matchedUser?.fullName || session.fullName,
      role: matchedUser?.userType || session.role,
      location: matchedUser?.location || session.location,
      store: matchedUser?.store || session.store,
      sheetDetails: matchedUser?.sheetDetails || session.sheetDetails,
    };

    if (!canSessionConfirmTask(actorSession, tk, taskKey, stores)) return;

    const now = new Date().toISOString();
    const { originFac, destFac } = getTicketFacStores(tk);
    const prevConf = tk.taskConfirmations || {};
    const hadAnyPickupBefore = Boolean(
      prevConf.pickupStoreConfirmed?.confirmed || prevConf.pickupDriverConfirmed?.confirmed
    );

    const nextConf: TicketTaskConfirmations = {
      ...prevConf,
      [taskKey]: {
        confirmed: true,
        confirmedAt: now,
        confirmedByName: actorSession.fullName,
        confirmedByEmployeeId: actorSession.employeeId,
        ...(note.trim() ? { note: note.trim() } : {}),
      },
    };

    let nextStage: WorkflowStage = tk.workflowStage || 'ticket_raised';
    let nextStatus: TicketStatus = tk.status;
    let closedAt = tk.closedAt;
    const newNotifs: NotificationItem[] = [];

    const updatedBase: MovementTicket = {
      ...tk,
      taskConfirmations: nextConf,
    };

    const driverDelivDone = Boolean(nextConf.driverDelivered?.confirmed);
    const destFacRecDone = Boolean(nextConf.destFacReceived?.confirmed || tk.destHandover);
    const destFacDelivDone = Boolean(nextConf.destFacDeliveredToFinal?.confirmed);
    const destFinalDone = Boolean(nextConf.destFinalReceived?.confirmed);

    if (taskKey === 'originFacReceived') {
      if (nextStage === 'ticket_raised') {
        nextStage = 'handed_over_to_origin_facilitating';
        nextStatus = stageToStatus(nextStage);
      }
      newNotifs.push(
        makeNotif(
          updatedBase,
          `Received at Fac. Store - ${originFac || 'Origin'}`,
          tk.assignedDriver
            ? `Goods received at ${originFac || 'Fac. Store'} — awaiting ${tk.assignedDriver} pickup`
            : `Goods received at ${originFac || 'Fac. Store'} — awaiting driver assignment`,
          'origin'
        )
      );
      if (tk.assignedDriver) {
        newNotifs.push(
          makeNotif(
            updatedBase,
            `Received at Fac. Store - ${originFac || 'Origin'}`,
            `Action: Confirm goods received from ${originFac || tk.origin}`,
            'driver',
            {
              recipientDriver: tk.assignedDriver,
              recipientDriverEmployeeId: tk.assignedDriverEmployeeId,
            }
          )
        );
      } else {
        markTicketAdminNotifsRead(ticketId);
        newNotifs.push(
          makeNotif(
            updatedBase,
            `Received at Fac. Store - ${originFac || 'Origin'}`,
            'Action: Admin to assign driver',
            'admin'
          )
        );
      }
    }

    if (taskKey === 'pickupStoreConfirmed' || taskKey === 'pickupDriverConfirmed') {
      // Trigger: As soon as EITHER store OR driver confirms collection -> Goods in Transit notification!
      if (!hadAnyPickupBefore) {
        if (
          nextStage === 'ticket_raised' ||
          nextStage === 'handed_over_to_origin_facilitating' ||
          nextStage === 'driver_assigned' ||
          nextStage === 'handed_over_by_facilitating_to_driver'
        ) {
          nextStage = 'collected_by_driver';
          nextStatus = 'in_progress';
        }
        const viaLabel = destFac ? ` (via ${destFac})` : '';
        newNotifs.push(
          makeNotif(
            updatedBase,
            `Goods in Transit - ${tk.origin} → ${tk.destination}`,
            `Shipment picked up${tk.assignedDriver ? ` by ${tk.assignedDriver}` : ''}${viaLabel}`,
            'destination'
          )
        );
        if (destFac) {
          newNotifs.push(
            makeNotif(
              updatedBase,
              `Goods in Transit - ${tk.origin} → ${destFac}`,
              `Shipment is on the way for facilitating drop-off`,
              'dest_fac'
            )
          );
        }
      }
    }

    // Completion check: both delivery side AND receiving store confirmations completed
    const isDeliveryComplete = destFac
      ? Boolean(driverDelivDone && destFacRecDone && destFacDelivDone && destFinalDone)
      : Boolean(driverDelivDone && destFinalDone);

    if (taskKey === 'driverDelivered') {
      if (destFac) {
        if (!destFacRecDone) {
          newNotifs.push(
            makeNotif(
              updatedBase,
              `Goods Delivered - ${destFac}`,
              `Action: Confirm goods received at ${destFac}`,
              'dest_fac'
            )
          );
        }
      } else {
        if (nextStage !== 'closed') {
          nextStage = 'pod_pending';
          nextStatus = 'in_progress';
        }
        if (!isDeliveryComplete && !destFinalDone) {
          newNotifs.push(
            makeNotif(
              updatedBase,
              `Goods Delivered - ${tk.destination}`,
              `Action: Confirm goods received`,
              'destination'
            )
          );
        }
      }
    }

    if (taskKey === 'destFacReceived') {
      if (nextStage !== 'closed' && nextStage !== 'pod_pending') {
        nextStage = 'dropoff_facilitating';
        nextStatus = 'in_progress';
      }
      newNotifs.push(
        makeNotif(
          updatedBase,
          `Received at Dest. Fac. Store - ${destFac || 'Facilitating Store'}`,
          `Action: Deliver to final location (${tk.destination})`,
          'dest_fac'
        )
      );
      newNotifs.push(
        makeNotif(
          updatedBase,
          `Received at Dest. Fac. Store - ${destFac || 'Facilitating Store'}`,
          `Shipment arrived at ${destFac || 'facilitating store'}; awaiting final delivery to ${tk.destination}`,
          'destination'
        )
      );
      if (!driverDelivDone && tk.assignedDriver) {
        newNotifs.push(
          makeNotif(
            updatedBase,
            `Fac. Store Confirmed Receipt - ${destFac || 'Dest.'}`,
            `Action: Confirm goods delivered to ${destFac}`,
            'driver',
            {
              recipientDriver: tk.assignedDriver,
              recipientDriverEmployeeId: tk.assignedDriverEmployeeId,
            }
          )
        );
      }
    }

    if (taskKey === 'destFacDeliveredToFinal') {
      if (nextStage !== 'closed') {
        nextStage = 'pod_pending';
        nextStatus = 'in_progress';
      }
      if (!isDeliveryComplete && !destFinalDone) {
        newNotifs.push(
          makeNotif(
            updatedBase,
            `Delivered to Final Location - ${tk.destination}`,
            `Action: Confirm goods received`,
            'destination'
          )
        );
      }
    }

    if (taskKey === 'destFinalReceived' && !isDeliveryComplete) {
      if (!driverDelivDone && tk.assignedDriver) {
        newNotifs.push(
          makeNotif(
            updatedBase,
            `Store Confirmed Receipt - ${tk.destination}`,
            `Action: Confirm goods delivered to ${destFac || tk.destination}`,
            'driver',
            {
              recipientDriver: tk.assignedDriver,
              recipientDriverEmployeeId: tk.assignedDriverEmployeeId,
            }
          )
        );
      }
    }

    const taskLogMeta: Record<TicketTaskKey, { step: string; role: string }> = {
      originFacReceived: {
        step: `Received at Fac. Store (${originFac || 'Origin'})`,
        role: 'Fac. Store (Origin)',
      },
      pickupStoreConfirmed: {
        step: 'Goods Collected by Driver (Store Confirmed)',
        role: originFac ? 'Fac. Store (Origin)' : 'Origin Store',
      },
      pickupDriverConfirmed: {
        step: 'Goods Received by Driver',
        role: 'Driver',
      },
      driverDelivered: {
        step: `Goods Delivered to ${destFac || tk.destination}`,
        role: 'Driver',
      },
      destFacReceived: {
        step: `Goods Received at Fac. Store (${destFac || 'Dest.'})`,
        role: 'Fac. Store (Dest.)',
      },
      destFacDeliveredToFinal: {
        step: `Delivered to Final Location (${tk.destination})`,
        role: 'Fac. Store (Dest.)',
      },
      destFinalReceived: {
        step: 'Goods Received (Final POD)',
        role: 'Final Destination',
      },
    };

    const meta = taskLogMeta[taskKey];
    let nextLogs = appendStageLog(
      tk,
      meta.step,
      meta.role,
      actorSession.fullName,
      actorSession.employeeId,
      now,
      note
    );

    if (isDeliveryComplete) {
      markTicketAdminNotifsRead(ticketId);
      nextStage = 'closed';
      nextStatus = 'completed';
      closedAt = now;
      nextLogs = [
        ...nextLogs,
        {
          id: 'log_' + Math.random().toString(36).slice(2, 11),
          step: 'Delivery Completed (Ticket Closed)',
          actorRole: 'System',
          actorName: 'All Parties Confirmed',
          timestamp: now,
        },
      ];
      newNotifs.push(
        makeNotif(
          updatedBase,
          'Delivery Completed',
          `${tk.origin} → ${tk.destination} confirmed by all parties`,
          'all_involved'
        )
      );
    }

    const updatedTicket: MovementTicket = {
      ...updatedBase,
      workflowStage: nextStage,
      status: nextStatus,
      ...(closedAt ? { closedAt } : {}),
      stageLogs: nextLogs,
    };

    setTickets((prev) => prev.map((item) => (item.id === ticketId ? updatedTicket : item)));
    patchTicketInFirestore(
      ticketId,
      {
        taskConfirmations: nextConf,
        workflowStage: nextStage,
        status: nextStatus,
        ...(closedAt ? { closedAt } : {}),
        stageLogs: nextLogs,
      },
      [],
      updatedTicket
    ).catch(reportFirebaseError);
    if (newNotifs.length > 0) {
      setNotifications((prev) => [...newNotifs, ...prev]);
      saveNotificationsBatchToFirestore(newNotifs).catch(reportFirebaseError);
    }
  };

  const handleSaveHandover = (
    id: string,
    target: 'origin' | 'dest' | 'origin_person' | 'dest_person',
    details: HandoverDetails
  ) => {
    const tk = tickets.find((item) => item.id === id);
    if (!tk || tk.status === 'cancelled') return;

    if (target === 'origin_person' || target === 'dest_person') {
      const person: EmployeeInfo = {
        employeeId: details.employeeId,
        fullName: details.fullName,
        designation: details.designation,
        mobile: details.mobile,
      };
      const personUpdated: MovementTicket = {
        ...tk,
        ...(target === 'origin_person'
          ? { originEmployee: person }
          : { destinationEmployee: person }),
      };
      setTickets((prev) =>
        prev.map((item) => (item.id === id ? personUpdated : item))
      );
      patchTicketInFirestore(
        id,
        target === 'origin_person'
          ? { originEmployee: person }
          : { destinationEmployee: person },
        [],
        personUpdated
      ).catch(reportFirebaseError);
      return;
    }

    const nextStage: WorkflowStage =
      target === 'origin'
        ? tk.workflowStage === 'ticket_raised' || !tk.workflowStage
          ? 'handed_over_to_origin_facilitating'
          : tk.workflowStage
        : 'dropoff_facilitating';
    const nextStatus = stageToStatus(nextStage);
    const updatedConf: TicketTaskConfirmations = {
      ...(tk.taskConfirmations || {}),
      ...(target === 'origin'
        ? {
            originFacReceived: {
              confirmed: true,
              confirmedAt: details.handedOverAt || new Date().toISOString(),
              confirmedByName: details.fullName,
              confirmedByEmployeeId: details.employeeId,
            },
          }
        : {
            destFacReceived: {
              confirmed: true,
              confirmedAt: details.handedOverAt || new Date().toISOString(),
              confirmedByName: details.fullName,
              confirmedByEmployeeId: details.employeeId,
            },
          }),
    };

    const updated: MovementTicket = {
      ...tk,
      ...(target === 'origin' ? { originHandover: details } : { destHandover: details }),
      taskConfirmations: updatedConf,
      workflowStage: nextStage,
      status: nextStatus,
      stageLogs: appendStageLog(
        tk,
        target === 'origin'
          ? `Handover to Fac. Store (${tk.originFacilitatingStore || 'Origin'})`
          : `Handover at Fac. Store (${tk.destFacilitatingStore || 'Dest.'})`,
        target === 'origin' ? 'Fac. Store (Origin)' : 'Fac. Store (Dest.)',
        details.fullName,
        details.employeeId,
        details.handedOverAt
      ),
    };
    setTickets((prev) => prev.map((item) => (item.id === id ? updated : item)));

    if (target === 'origin' && !tk.assignedDriver) {
      markTicketAdminNotifsRead(id);
    }

    const notif =
      target === 'origin'
        ? tk.assignedDriver
          ? makeNotif(
              updated,
              `Handover Done - ${tk.originFacilitatingStore || 'Origin Fac. Store'}`,
              `Action: Collect & confirm goods received from ${tk.originFacilitatingStore || tk.origin}`,
              'driver',
              {
                recipientDriver: tk.assignedDriver,
                recipientDriverEmployeeId: tk.assignedDriverEmployeeId,
              }
            )
          : makeNotif(
              updated,
              `Handover Done - ${tk.originFacilitatingStore || 'Origin Fac. Store'}`,
              'Action: Admin to assign driver',
              'admin'
            )
        : makeNotif(
            updated,
            `Dropped at Dest. Fac. Store - ${tk.destFacilitatingStore || 'Dest. Fac. Store'}`,
            `Action: Deliver to final location (${tk.destination})`,
            'dest_fac'
          );
    setNotifications((n) => [notif, ...n]);
    patchTicketInFirestore(
      id,
      {
        ...(target === 'origin' ? { originHandover: details } : { destHandover: details }),
        taskConfirmations: updatedConf,
        workflowStage: nextStage,
        status: nextStatus,
        stageLogs: updated.stageLogs,
      },
      [],
      updated
    ).catch(reportFirebaseError);
    saveNotificationsBatchToFirestore([notif]).catch(reportFirebaseError);
  };

  const resolveActorSession = (): UserSession | null => {
    if (!session) return null;
    const matchedUser = users.find(
      (u) => normalizeEmpNumber(u.employeeId) === normalizeEmpNumber(session.employeeId)
    );
    return {
      ...session,
      fullName: matchedUser?.fullName || session.fullName,
      role: matchedUser?.userType || session.role,
      location: matchedUser?.location || session.location,
      store: matchedUser?.store || session.store,
      sheetDetails: matchedUser?.sheetDetails || session.sheetDetails,
    };
  };

  const handleCancelTicket = (ticketId: string, reason: string) => {
    const tk = tickets.find((item) => item.id === ticketId);
    const actorSession = resolveActorSession();
    if (!tk || !actorSession) return;
    if (!canSessionCancelTicket(actorSession, tk, stores)) return;

    const nowIso = new Date().toISOString();
    const cleanReason = reason.trim();
    const updated: MovementTicket = {
      ...tk,
      status: 'cancelled',
      cancelledAt: nowIso,
      cancelledBy: actorSession.fullName,
      ...(cleanReason ? { cancelReason: cleanReason } : { cancelReason: undefined }),
      previousStatus: tk.status,
      previousWorkflowStage: tk.workflowStage || 'ticket_raised',
      stageLogs: appendStageLog(
        tk,
        'Shipment Cancelled',
        'Origin Store',
        actorSession.fullName,
        actorSession.employeeId,
        nowIso,
        cleanReason || undefined
      ),
    };

    setTickets((prev) => prev.map((item) => (item.id === ticketId ? updated : item)));
    markTicketAdminNotifsRead(ticketId);

    const cancelNotif = makeNotif(
      updated,
      'Shipment Cancelled',
      cleanReason
        ? `Cancelled by ${actorSession.fullName} — Reason: ${cleanReason}`
        : `Cancelled by ${actorSession.fullName} (${tk.origin} → ${tk.destination})`,
      'all_involved'
    );
    setNotifications((prev) => [cancelNotif, ...prev]);
    patchTicketInFirestore(
      ticketId,
      {
        status: 'cancelled',
        cancelledAt: nowIso,
        cancelledBy: actorSession.fullName,
        ...(cleanReason ? { cancelReason: cleanReason } : {}),
        previousStatus: tk.status,
        previousWorkflowStage: tk.workflowStage || 'ticket_raised',
        stageLogs: updated.stageLogs,
      },
      cleanReason ? [] : ['cancelReason'],
      updated
    ).catch(reportFirebaseError);
    saveNotificationsBatchToFirestore([cancelNotif]).catch(reportFirebaseError);
  };

  const handleReopenTicket = (ticketId: string) => {
    const tk = tickets.find((item) => item.id === ticketId);
    const actorSession = resolveActorSession();
    if (!tk || !actorSession) return;
    if (!canSessionReopenTicket(actorSession, tk, stores)) return;

    const nowIso = new Date().toISOString();
    const restoredStage: WorkflowStage =
      tk.previousWorkflowStage || (tk.assignedDriver ? 'driver_assigned' : 'ticket_raised');
    const restoredStatus: TicketStatus =
      tk.previousStatus && tk.previousStatus !== 'cancelled'
        ? tk.previousStatus
        : tk.assignedDriver
          ? 'approved'
          : 'pending';

    const updated: MovementTicket = {
      ...tk,
      status: restoredStatus,
      workflowStage: restoredStage,
      cancelledAt: undefined,
      cancelledBy: undefined,
      cancelReason: undefined,
      previousStatus: undefined,
      previousWorkflowStage: undefined,
      stageLogs: appendStageLog(
        tk,
        'Ticket Re-Opened',
        'Origin Store',
        actorSession.fullName,
        actorSession.employeeId,
        nowIso
      ),
    };

    setTickets((prev) => prev.map((item) => (item.id === ticketId ? updated : item)));

    const reopenNotif = makeNotif(
      updated,
      'Ticket Re-Opened',
      `Re-opened by ${actorSession.fullName} (${tk.origin} → ${tk.destination})`,
      'all_involved'
    );
    setNotifications((prev) => [reopenNotif, ...prev]);
    patchTicketInFirestore(
      ticketId,
      {
        status: restoredStatus,
        workflowStage: restoredStage,
        stageLogs: updated.stageLogs,
      },
      ['cancelledAt', 'cancelledBy', 'cancelReason', 'previousStatus', 'previousWorkflowStage'],
      updated
    ).catch(reportFirebaseError);
    saveNotificationsBatchToFirestore([reopenNotif]).catch(reportFirebaseError);
  };

  const handleDeleteTicket = (id: string) => {
    setTickets((prev) => prev.filter((tk) => tk.id !== id));
    deleteTicketFromFirestore(id).catch(reportFirebaseError);
  };

  const savePackedUsersVersion = (nextUsers: PortalUser[]) => {
    saveUsersRosterPackedToFirestore(nextUsers)
      .then((usersUpdatedAt) => {
        const prevVer = safeReadStorage<LocalMasterVersions>(MASTER_VERSIONS_KEY, {});
        localStorage.setItem(
          MASTER_VERSIONS_KEY,
          JSON.stringify({ ...prevVer, usersUpdatedAt })
        );
      })
      .catch(reportFirebaseError);
  };

  const handleAddUser = (user: PortalUser) => {
    const nextUsers = [user, ...users];
    setUsers(nextUsers);
    savePackedUsersVersion(nextUsers);
  };

  const handleUpdateUser = (updatedUser: PortalUser) => {
    const nextUsers = users.map((u) =>
      normalizeEmpNumber(u.employeeId) === normalizeEmpNumber(updatedUser.employeeId)
        ? {
            ...u,
            ...updatedUser,
            password: updatedUser.password || u.password,
            passwordChanged: u.passwordChanged || updatedUser.passwordChanged,
            passwordUpdatedAt: u.passwordUpdatedAt || updatedUser.passwordUpdatedAt,
          }
        : u
    );
    setUsers(nextUsers);
    savePackedUsersVersion(nextUsers);
  };

  const handleDeleteUser = (employeeId: string) => {
    const nextUsers = users.filter((u) => u.employeeId !== employeeId);
    setUsers(nextUsers);
    savePackedUsersVersion(nextUsers);
  };

  const handleResetUserPassword = async (employeeId: string) => {
    await deleteUserCredentialFromFirestore(employeeId);
    clearStoredPassword(employeeId);
    const targetKey = normalizeEmpNumber(employeeId);
    setUsers((prev) =>
      prev.map((u) =>
        normalizeEmpNumber(u.employeeId) === targetKey
          ? {
              ...u,
              password: undefined,
              passwordChanged: false,
              passwordUpdatedAt: undefined,
            }
          : u
      )
    );
  };

  const handleAddLocation = (locName: string) => {
    const trimmed = locName.trim();
    if (!trimmed || locations.includes(trimmed)) return;
    const next = [...locations, trimmed];
    setLocations(next);
    saveLocationsOnlyToFirestore(next)
      .then((locationsUpdatedAt) => {
        const prevVer = safeReadStorage<LocalMasterVersions>(MASTER_VERSIONS_KEY, {});
        localStorage.setItem(
          MASTER_VERSIONS_KEY,
          JSON.stringify({ ...prevVer, locationsUpdatedAt })
        );
      })
      .catch(reportFirebaseError);
  };

  const handleDeleteLocation = (locName: string) => {
    const next = locations.filter((l) => l !== locName);
    setLocations(next);
    saveLocationsOnlyToFirestore(next)
      .then((locationsUpdatedAt) => {
        const prevVer = safeReadStorage<LocalMasterVersions>(MASTER_VERSIONS_KEY, {});
        localStorage.setItem(
          MASTER_VERSIONS_KEY,
          JSON.stringify({ ...prevVer, locationsUpdatedAt })
        );
      })
      .catch(reportFirebaseError);
  };

  const handleMarkNotificationRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    markNotificationReadInFirestore(id).catch(reportFirebaseError);
  };

  const handleMarkAllNotificationsRead = () => {
    const actor = resolveActorSession();
    if (!actor) return;
    const unreadIds = notifications
      .filter((n) => !n.read && isNotificationForUser(n, actor, tickets, stores))
      .map((n) => n.id);
    if (unreadIds.length === 0) return;
    const idSet = new Set(unreadIds);
    setNotifications((prev) =>
      prev.map((n) => (idSet.has(n.id) ? { ...n, read: true } : n))
    );
    markAllNotificationsReadInFirestore(unreadIds).catch(reportFirebaseError);
  };

  const handleDismissNotification = (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    deleteNotificationFromFirestore(id).catch(reportFirebaseError);
  };

  const handleUpdateSession = (updated: Partial<UserSession>) => {
    if (!session) return;
    const contactUpdates: Partial<UserSession> = {};
    if (updated.email !== undefined) contactUpdates.email = updated.email;
    if (updated.mobile !== undefined) contactUpdates.mobile = updated.mobile;
    if (updated.password !== undefined) contactUpdates.password = updated.password;

    if (contactUpdates.email !== undefined || contactUpdates.mobile !== undefined) {
      saveUserContactOverride(session.employeeId, {
        email: contactUpdates.email,
        mobile: contactUpdates.mobile,
      });
      patchUserCredentialContactInFirestore(session.employeeId, {
        email: contactUpdates.email,
        mobile: contactUpdates.mobile,
      }).catch(reportFirebaseError);
    }

    const targetKey = normalizeEmpNumber(session.employeeId);
    const nextUsers = users.map((u) =>
      normalizeEmpNumber(u.employeeId) === targetKey
        ? {
            ...u,
            ...(contactUpdates.email !== undefined ? { email: contactUpdates.email } : {}),
            ...(contactUpdates.mobile !== undefined ? { mobile: contactUpdates.mobile } : {}),
            ...(contactUpdates.password !== undefined ? { password: contactUpdates.password } : {}),
          }
        : u
    );
    setUsers(nextUsers);
    if (contactUpdates.email !== undefined || contactUpdates.mobile !== undefined) {
      savePackedUsersVersion(nextUsers);
    }
    setSession((prev) => (prev ? { ...prev, ...contactUpdates } : null));
  };

  const handleSetPermanentPassword = async (newPassword: string) => {
    if (!session) return;
    const salt = generateSalt();
    const passwordHash = await hashPasswordWithSalt(newPassword, salt);
    await saveUserCredentialPasswordToFirestore({
      employeeId: session.employeeId,
      passwordHash,
      passwordSalt: salt,
      email: session.email,
      mobile: session.mobile,
    });
    const updatedAt = savePermanentPassword(session.employeeId, newPassword);
    const targetKey = normalizeEmpNumber(session.employeeId);
    setUsers((prevUsers) =>
      prevUsers.map((u) =>
        normalizeEmpNumber(u.employeeId) === targetKey
          ? {
              ...u,
              password: newPassword,
              passwordChanged: true,
              passwordUpdatedAt: updatedAt,
            }
          : u
      )
    );
    setSession((prev) =>
      prev
        ? {
            ...prev,
            password: newPassword,
            mustResetPassword: false,
          }
        : null
    );
  };

  if (!session) {
    return (
      <LoginScreen
        users={users}
        onLogin={(matched, mustResetPassword) => {
          setActiveTab('dashboard');
          setSession({
            employeeId: matched.employeeId,
            username: matched.employeeId,
            fullName: matched.fullName,
            email: matched.email || '',
            mobile: matched.mobile || '',
            designation: matched.designation || 'Staff',
            role: matched.userType,
            userTypeLabel: matched.userTypeLabel,
            location: matched.location,
            store: matched.store,
            ...(matched.sheetDetails ? { sheetDetails: sanitizeSheetDetails(matched.sheetDetails) } : {}),
            mustResetPassword,
          });
        }}
        lang={lang}
        onToggleLang={handleToggleLang}
      />
    );
  }

  if (session.mustResetPassword) {
    return (
      <ForcePasswordResetScreen
        session={session}
        onCompleteReset={handleSetPermanentPassword}
        onLogout={() => setSession(null)}
        lang={lang}
      />
    );
  }

  const matchedSessionUser = users.find(
    (u) => normalizeEmpNumber(u.employeeId) === normalizeEmpNumber(session.employeeId)
  );
  const rawLiveDetails = sanitizeSheetDetails(
    matchedSessionUser?.sheetDetails || session.sheetDetails
  );
  const { privilegeLabel: livePrivLabel, cleanedDetails: liveSheetDetails } =
    extractPrivilegeFromSheetDetails(rawLiveDetails);
  const resolvedLiveLabel =
    livePrivLabel || matchedSessionUser?.userTypeLabel || session.userTypeLabel;
  const resolvedLiveRole: UserRole = livePrivLabel
    ? inferUserRoleFromLabel(livePrivLabel)
    : matchedSessionUser?.userType || session.role;
  const liveSession: UserSession = {
    ...session,
    fullName: matchedSessionUser?.fullName || session.fullName,
    email: matchedSessionUser?.email ?? session.email,
    mobile: matchedSessionUser?.mobile ?? session.mobile,
    designation: matchedSessionUser?.designation || session.designation,
    role: resolvedLiveRole,
    ...(resolvedLiveLabel ? { userTypeLabel: resolvedLiveLabel } : {}),
    location: matchedSessionUser?.location || session.location,
    store: matchedSessionUser?.store || session.store,
    ...(liveSheetDetails ? { sheetDetails: liveSheetDetails } : {}),
  };

  const isAdmin = liveSession.role === 'admin';

  const handleSelectTab = (tab: PortalTab) => {
    setFocusedTicket(null);
    setActiveTab(tab);
  };

  const handleNavigateToTicket = (ticketNumber?: string) => {
    if (ticketNumber && ticketNumber.trim()) {
      setFocusedTicket({ ticketNumber: ticketNumber.trim(), nonce: Date.now() });
    } else {
      setFocusedTicket(null);
    }
    setActiveTab(isAdmin ? 'admin_tickets' : 'track_ticket');
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 flex flex-col font-sans print:bg-white print:min-h-0">
      <PortalHeader
        session={liveSession}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenSettings={() => setIsSettingsOpen(true)}
        notifications={notifications}
        tickets={tickets}
        stores={stores}
        onMarkNotificationRead={handleMarkNotificationRead}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
        onDismissNotification={handleDismissNotification}
        onNavigateToTicket={handleNavigateToTicket}
        lang={lang}
        onToggleLang={handleToggleLang}
        onLogout={() => setSession(null)}
      />

      <main className="flex-1 py-6 max-w-7xl mx-auto w-full px-4 sm:px-6 print:p-0 print:max-w-none">
        {firebaseErrorMessage && activeTab !== 'sheets' && (
          <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-medium print:hidden">
            <span className="break-words">{firebaseErrorMessage}</span>
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleSelectTab('sheets')}
                className="px-3 py-1.5 bg-white hover:bg-rose-100 border border-rose-300 text-rose-800 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                Open Google Sheets
              </button>
            )}
          </div>
        )}
        {activeTab === 'dashboard' && (
          <DashboardView
            tickets={tickets}
            session={liveSession}
            stores={stores}
            users={users}
            drivers={drivers}
            onAssignDriver={handleAssignDriver}
            onConfirmTask={handleConfirmTask}
            onCancelTicket={handleCancelTicket}
            onReopenTicket={handleReopenTicket}
            onOpenTicketDetails={handleNavigateToTicket}
            lang={lang}
          />
        )}
        {liveSession.role !== 'driver' && activeTab === 'new_ticket' && (
          <NewTicketView
            locations={locationItems}
            stores={stores}
            users={users}
            session={liveSession}
            onSubmitTicket={handleCreateTicket}
            lang={lang}
          />
        )}
        {activeTab === 'track_ticket' && (
          <TrackTicketView
            tickets={tickets}
            stores={stores}
            users={users}
            session={liveSession}
            onConfirmTask={handleConfirmTask}
            onCancelTicket={handleCancelTicket}
            onReopenTicket={handleReopenTicket}
            focusTicket={focusedTicket}
            onClearFocusTicket={() => setFocusedTicket(null)}
            lang={lang}
          />
        )}
        {isAdmin && activeTab === 'admin_tickets' && (
          <AdminTicketsView
            tickets={tickets}
            drivers={drivers}
            users={users}
            stores={stores}
            session={liveSession}
            onConfirmTask={handleConfirmTask}
            onCancelTicket={handleCancelTicket}
            onReopenTicket={handleReopenTicket}
            onUpdateWorkflowStage={handleUpdateWorkflowStage}
            onAssignDriver={handleAssignDriver}
            onSaveHandover={handleSaveHandover}
            onDeleteTicket={handleDeleteTicket}
            focusTicket={focusedTicket}
            onClearFocusTicket={() => setFocusedTicket(null)}
            lang={lang}
          />
        )}
        {isAdmin && activeTab === 'manage_users' && (
          <ManageUsersView
            users={users}
            userTypes={userTypes}
            stores={stores}
            locations={locations}
            onAddUser={handleAddUser}
            onUpdateUser={handleUpdateUser}
            onDeleteUser={handleDeleteUser}
            onResetUserPassword={handleResetUserPassword}
            lang={lang}
          />
        )}
        {isAdmin && activeTab === 'reports' && (
          <ReportsView
            tickets={tickets}
            drivers={drivers}
            stores={stores}
            users={users}
            session={liveSession}
            onAssignDriver={handleAssignDriver}
            onConfirmTask={handleConfirmTask}
            lang={lang}
          />
        )}
        {isAdmin && activeTab === 'locations' && (
          <LocationsView
            locations={locationItems}
            onAddLocation={(l) => handleAddLocation(l.name)}
            onDeleteLocation={(id) => {
              const item = locationItems.find((l) => l.id === id);
              if (item) handleDeleteLocation(item.name);
            }}
            lang={lang}
          />
        )}
        {isAdmin && activeTab === 'sheets' && (
          <GoogleSheetsView
            config={sheetsConfig}
            tickets={tickets}
            notifications={notifications}
            locations={locations}
            stores={stores}
            usersCount={users.length}
            firebaseErrorMessage={firebaseErrorMessage}
            onSyncPublicSheet={handleSyncPublicSheet}
            onImportMasterFiles={handleImportMasterFiles}
            lang={lang}
          />
        )}
        {activeTab === 'notifications' && (
          <NotificationsView
            notifications={notifications}
            tickets={tickets}
            stores={stores}
            session={liveSession}
            onMarkAsRead={handleMarkNotificationRead}
            onMarkAllAsRead={handleMarkAllNotificationsRead}
            onDismiss={handleDismissNotification}
            onNavigateToTicket={handleNavigateToTicket}
            lang={lang}
          />
        )}
      </main>

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        session={liveSession}
        currentUserPassword={matchedSessionUser?.password}
        onUpdateSession={handleUpdateSession}
        onResetPassword={handleSetPermanentPassword}
        lang={lang}
      />

      {copiedTicketToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 bg-[#0c2340] text-white border border-amber-400/50 rounded-full shadow-xl text-xs font-bold flex items-center gap-2 pointer-events-none"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>Copied: {copiedTicketToast}</span>
        </div>
      )}
    </div>
  );
}
