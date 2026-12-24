import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  writeBatch,
  onSnapshot,
  query,
  orderBy,
  limit,
  startAfter,
  Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  MovementTicket,
  NotificationItem,
  PortalUser,
  StoreItem,
} from '../types';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Enable IndexedDB persistent multi-tab cache so repeat refreshes only bill CHANGED docs
function initDb() {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = initDb();
export const firebaseAuth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: firebaseAuth.currentUser?.uid,
      email: firebaseAuth.currentUser?.email,
      emailVerified: firebaseAuth.currentUser?.emailVerified,
      isAnonymous: firebaseAuth.currentUser?.isAnonymous,
      tenantId: firebaseAuth.currentUser?.tenantId,
      providerInfo:
        firebaseAuth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const SESSION_CONN_CHECK_KEY = 'firestore_conn_checked_v1';

// Check Firestore connectivity once per browser session (saves repeated server reads on reload)
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    if (sessionStorage.getItem(SESSION_CONN_CHECK_KEY) === '1') {
      return true;
    }
    await getDocFromServer(doc(db, 'test', 'connection'));
    sessionStorage.setItem(SESSION_CONN_CHECK_KEY, '1');
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

function sanitizeId(raw: string): string {
  const clean = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return clean.slice(0, 120) || 'id_' + Math.random().toString(36).slice(2, 10);
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined && item !== null)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined && v !== null) {
        out[k] = stripUndefined(v);
      }
    });
    return out as T;
  }
  return value;
}

function truncate(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

const VALID_TICKET_STATUSES = new Set([
  'pending',
  'in_progress',
  'approved',
  'completed',
  'rejected',
  'cancelled',
]);

const VALID_WORKFLOW_STAGES = new Set([
  'ticket_raised',
  'handed_over_to_origin_facilitating',
  'driver_assigned',
  'handed_over_by_facilitating_to_driver',
  'collected_by_driver',
  'dropoff_facilitating',
  'pod_pending',
  'closed',
]);

const TICKET_STRING_MAX_LENGTHS: Record<string, number> = {
  store: 200,
  originFacilitatingStore: 200,
  originFacilitatingContactMobile: 64,
  originFacilitatingContactEmail: 200,
  destFacilitatingStore: 200,
  destFacilitatingContactMobile: 64,
  destFacilitatingContactEmail: 200,
  remarks: 1000,
  closedAt: 64,
  createdBy: 200,
  createdByEmployeeId: 64,
  createdByDesignation: 200,
  createdByMobile: 64,
  contactEmail: 200,
  contactMobile: 64,
  originContactMobile: 64,
  originContactEmail: 200,
  destinationContactMobile: 64,
  destinationContactEmail: 200,
  storeContactMobile: 64,
  storeContactEmail: 200,
  assignedDriver: 200,
  assignedDriverEmployeeId: 64,
  cancelledAt: 64,
  cancelledBy: 200,
  cancelReason: 500,
};

const ALLOWED_TICKET_KEYS = new Set<string>([
  'id',
  'ticketNumber',
  'origin',
  'destination',
  'store',
  'useFacilitatingStore',
  'useOriginFacilitating',
  'originFacilitatingStore',
  'originFacilitatingContactMobile',
  'originFacilitatingContactEmail',
  'originHandover',
  'useDestFacilitating',
  'destFacilitatingStore',
  'destFacilitatingContactMobile',
  'destFacilitatingContactEmail',
  'destHandover',
  'workflowStage',
  'closedAt',
  'cartons',
  'properlyPacked',
  'properlyMarked',
  'remarks',
  'status',
  'createdAt',
  'createdBy',
  'createdByEmployeeId',
  'createdByDesignation',
  'createdByMobile',
  'originEmployee',
  'destinationEmployee',
  'contactEmail',
  'contactMobile',
  'originContactMobile',
  'originContactEmail',
  'destinationContactMobile',
  'destinationContactEmail',
  'storeContactMobile',
  'storeContactEmail',
  'assignedDriver',
  'assignedDriverEmployeeId',
  'taskConfirmations',
  'stageLogs',
  'cancelledAt',
  'cancelledBy',
  'cancelReason',
  'previousStatus',
  'previousWorkflowStage',
]);

function normalizeWorkflowStageValue(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  const mapped =
    trimmed === 'handed_over_to_facilitating'
      ? 'handed_over_by_facilitating_to_driver'
      : trimmed;
  return VALID_WORKFLOW_STAGES.has(mapped) ? mapped : undefined;
}

function normalizeTicketStatusValue(raw: unknown, fallback?: string): string | undefined {
  if (typeof raw === 'string' && VALID_TICKET_STATUSES.has(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function compactStageLogs(stageLogs: MovementTicket['stageLogs']) {
  if (!Array.isArray(stageLogs)) return undefined;
  return stageLogs
    .filter((entry) => Boolean(entry && typeof entry === 'object'))
    .slice(-60)
    .map((entry) =>
      stripUndefined({
        id: truncate(entry.id || 'log_' + Math.random().toString(36).slice(2, 9), 64),
        step: truncate(entry.step, 120),
        actorRole: truncate(entry.actorRole, 80),
        actorName: truncate(entry.actorName, 160),
        ...(entry.actorEmployeeId
          ? { actorEmployeeId: truncate(entry.actorEmployeeId, 64) }
          : {}),
        timestamp: truncate(entry.timestamp, 64),
        ...(entry.note ? { note: truncate(entry.note, 300) } : {}),
      })
    );
}

function normalizeTicketForFirestore(tk: MovementTicket): Record<string, unknown> {
  const id = sanitizeId(tk.id);
  const ticketNumber = truncate(tk.ticketNumber, 40)
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-');
  const stageLogs = compactStageLogs(tk.stageLogs);
  const workflowStage = normalizeWorkflowStageValue(tk.workflowStage);
  const previousWorkflowStage = normalizeWorkflowStageValue(tk.previousWorkflowStage);
  const status = normalizeTicketStatusValue(tk.status, 'pending')!;
  const previousStatus = normalizeTicketStatusValue(tk.previousStatus);

  const sanitized: Record<string, unknown> = {
    id,
    ticketNumber: ticketNumber || 'MVT-0000',
    origin: truncate(tk.origin, 200),
    destination: truncate(tk.destination, 200),
    store: truncate(tk.store || '', 200),
    cartons: Math.max(0, Math.min(1000000, Number(tk.cartons) || 0)),
    properlyPacked: Boolean(tk.properlyPacked),
    properlyMarked: Boolean(tk.properlyMarked),
    remarks: truncate(tk.remarks || '', 1000),
    status,
    createdAt: truncate(tk.createdAt || new Date().toISOString(), 64),
    createdBy: truncate(tk.createdBy || 'Admin', 200),
    ...(workflowStage ? { workflowStage } : {}),
    ...(previousStatus ? { previousStatus } : {}),
    ...(previousWorkflowStage ? { previousWorkflowStage } : {}),
    ...(stageLogs ? { stageLogs } : {}),
  };

  Object.entries(tk as unknown as Record<string, unknown>).forEach(([key, val]) => {
    if (!ALLOWED_TICKET_KEYS.has(key) || key in sanitized) return;
    if (val === undefined || val === null) return;
    if (key in TICKET_STRING_MAX_LENGTHS) {
      sanitized[key] = truncate(val, TICKET_STRING_MAX_LENGTHS[key]);
    } else if (
      key === 'useFacilitatingStore' ||
      key === 'useOriginFacilitating' ||
      key === 'useDestFacilitating'
    ) {
      sanitized[key] = Boolean(val);
    } else if (typeof val === 'object') {
      sanitized[key] = stripUndefined(val);
    }
  });

  return stripUndefined(sanitized);
}

function normalizeTicketPatchChanges(
  changes: Record<string, unknown>
): { patch: Record<string, unknown>; autoClearKeys: string[] } {
  const patch: Record<string, unknown> = {};
  const autoClearKeys: string[] = [];

  Object.entries(changes).forEach(([key, val]) => {
    if (!ALLOWED_TICKET_KEYS.has(key)) return;
    if (val === undefined) return;
    if (val === null) {
      autoClearKeys.push(key);
      return;
    }
    if (key === 'stageLogs') {
      const compacted = compactStageLogs(val as MovementTicket['stageLogs']);
      if (compacted) patch.stageLogs = compacted;
      return;
    }
    if (key === 'workflowStage' || key === 'previousWorkflowStage') {
      const normalizedStage = normalizeWorkflowStageValue(val);
      if (normalizedStage) patch[key] = normalizedStage;
      return;
    }
    if (key === 'status' || key === 'previousStatus') {
      const normalizedStatus = normalizeTicketStatusValue(val);
      if (normalizedStatus) patch[key] = normalizedStatus;
      return;
    }
    if (key in TICKET_STRING_MAX_LENGTHS) {
      patch[key] = truncate(val, TICKET_STRING_MAX_LENGTHS[key]);
      return;
    }
    if (typeof val === 'object') {
      patch[key] = stripUndefined(val);
      return;
    }
    patch[key] = val;
  });

  return { patch: stripUndefined(patch), autoClearKeys };
}

function normalizeNotificationForFirestore(
  n: NotificationItem
): Record<string, unknown> {
  const id = sanitizeId(n.id);
  const parsedMs = Date.parse(n.createdAt);
  const createdAtIso =
    (n as NotificationItem & { createdAtIso?: string }).createdAtIso ||
    (!Number.isNaN(parsedMs) ? new Date(parsedMs).toISOString() : new Date().toISOString());

  return stripUndefined({
    id,
    ...(n.ticketId ? { ticketId: truncate(n.ticketId, 128) } : {}),
    ...(n.ticketNumber ? { ticketNumber: truncate(n.ticketNumber, 40) } : {}),
    title: truncate(n.title || 'Update', 250),
    message: truncate(n.message || '', 600),
    ...(n.recipientTarget ? { recipientTarget: n.recipientTarget } : {}),
    ...(n.recipientRole ? { recipientRole: n.recipientRole } : {}),
    ...(n.recipientLocation ? { recipientLocation: truncate(n.recipientLocation, 200) } : {}),
    ...(n.recipientDestination
      ? { recipientDestination: truncate(n.recipientDestination, 200) }
      : {}),
    ...(n.recipientStore ? { recipientStore: truncate(n.recipientStore, 200) } : {}),
    ...(n.recipientOriginFacStore
      ? { recipientOriginFacStore: truncate(n.recipientOriginFacStore, 200) }
      : {}),
    ...(n.recipientDestFacStore
      ? { recipientDestFacStore: truncate(n.recipientDestFacStore, 200) }
      : {}),
    ...(n.recipientDriver ? { recipientDriver: truncate(n.recipientDriver, 200) } : {}),
    ...(n.recipientDriverEmployeeId
      ? { recipientDriverEmployeeId: truncate(n.recipientDriverEmployeeId, 64) }
      : {}),
    ...(n.recipientEmployeeId
      ? { recipientEmployeeId: truncate(n.recipientEmployeeId, 64) }
      : {}),
    ...(n.recipientUserName ? { recipientUserName: truncate(n.recipientUserName, 200) } : {}),
    createdAt: truncate(n.createdAt || new Date().toLocaleString(), 80),
    createdAtIso: truncate(createdAtIso, 64),
    read: Boolean(n.read),
  });
}

export interface CloudSettingsMeta {
  publicSheetUrl?: string;
  usersSheetUrl?: string;
  storesTab?: string;
  usersTab?: string;
  storesUpdatedAt?: string;
  locationsUpdatedAt?: string;
  usersUpdatedAt?: string;
  usersChunks?: number;
  storesCount?: number;
  locationsCount?: number;
  usersCount?: number;
  updatedAt: string;
}

export const LIVE_TICKETS_LIMIT = 200;
export const LIVE_NOTIFICATIONS_LIMIT = 80;
export const OLDER_TICKETS_PAGE_SIZE = 200;

export function subscribeTickets(
  onData: (tickets: MovementTicket[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'tickets';
  const q = query(
    collection(db, path),
    orderBy('createdAt', 'desc'),
    limit(LIVE_TICKETS_LIMIT)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: MovementTicket[] = snapshot.docs.map(
        (d) => d.data() as MovementTicket
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchOlderTicketsFromFirestore(
  afterCreatedAt: string
): Promise<MovementTicket[]> {
  const path = 'tickets';
  try {
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      startAfter(afterCreatedAt),
      limit(OLDER_TICKETS_PAGE_SIZE)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MovementTicket);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeNotifications(
  onData: (notifications: NotificationItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(
    collection(db, path),
    orderBy('createdAtIso', 'desc'),
    limit(LIVE_NOTIFICATIONS_LIMIT)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: NotificationItem[] = snapshot.docs.map(
        (d) => d.data() as NotificationItem
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveTicketToFirestore(ticket: MovementTicket): Promise<void> {
  const payload = normalizeTicketForFirestore(ticket);
  const id = String(payload.id);
  const path = `tickets/${id}`;
  try {
    await setDoc(doc(db, 'tickets', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function isPermissionOrMissingError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code || '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'permission-denied' ||
    code === 'not-found' ||
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('No document to update')
  );
}

export async function patchTicketInFirestore(
  ticketId: string,
  changes: Record<string, unknown>,
  clearKeys: string[] = [],
  fallbackTicket?: MovementTicket
): Promise<void> {
  const id = sanitizeId(ticketId);
  const path = `tickets/${id}`;
  const docRef = doc(db, 'tickets', id);
  const { patch, autoClearKeys } = normalizeTicketPatchChanges(changes);
  const cleanChanges: Record<string, unknown> = { ...patch };

  [...clearKeys, ...autoClearKeys].forEach((k) => {
    if (ALLOWED_TICKET_KEYS.has(k)) {
      cleanChanges[k] = deleteField();
    }
  });

  if (Object.keys(cleanChanges).length === 0) return;

  try {
    await updateDoc(docRef, cleanChanges);
  } catch (error) {
    if (fallbackTicket && isPermissionOrMissingError(error)) {
      try {
        const repaired = normalizeTicketForFirestore({
          ...fallbackTicket,
          id,
        });
        const existingSnap = await getDoc(docRef);
        if (existingSnap.exists()) {
          const serverData = existingSnap.data() as Record<string, unknown>;
          if (typeof serverData.id === 'string' && serverData.id) {
            repaired.id = serverData.id;
          }
          if (typeof serverData.ticketNumber === 'string' && serverData.ticketNumber) {
            repaired.ticketNumber = serverData.ticketNumber;
          }
          if (typeof serverData.createdAt === 'string' && serverData.createdAt) {
            repaired.createdAt = serverData.createdAt;
          }
        }
        await setDoc(docRef, repaired);
        return;
      } catch (repairError) {
        handleFirestoreError(repairError, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTicketFromFirestore(ticketId: string): Promise<void> {
  const id = sanitizeId(ticketId);
  const path = `tickets/${id}`;
  try {
    await deleteDoc(doc(db, 'tickets', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveNotificationsBatchToFirestore(
  notifs: NotificationItem[]
): Promise<void> {
  if (notifs.length === 0) return;
  const path = 'notifications';
  try {
    const batch = writeBatch(db);
    notifs.forEach((n) => {
      const payload = normalizeNotificationForFirestore(n);
      const id = String(payload.id);
      batch.set(doc(db, 'notifications', id), payload);
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markNotificationReadInFirestore(id: string): Promise<void> {
  const cleanId = sanitizeId(id);
  const path = `notifications/${cleanId}`;
  try {
    await updateDoc(doc(db, 'notifications', cleanId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsReadInFirestore(
  ids: string[]
): Promise<void> {
  if (ids.length === 0) return;
  const path = 'notifications';
  try {
    const chunkSize = 400;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const batch = writeBatch(db);
      ids.slice(i, i + chunkSize).forEach((id) => {
        batch.update(doc(db, 'notifications', sanitizeId(id)), { read: true });
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNotificationFromFirestore(id: string): Promise<void> {
  const cleanId = sanitizeId(id);
  const path = `notifications/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'notifications', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Compact user object WITHOUT passwords and with bounded sheetDetails so ~1000 users fit in 1-2 docs
function toCompactRosterPayload(u: PortalUser): Record<string, unknown> {
  const employeeId = sanitizeId(u.employeeId);
  let compactDetails: Record<string, string> | undefined;
  if (u.sheetDetails && typeof u.sheetDetails === 'object') {
    const entries = Object.entries(u.sheetDetails)
      .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
      .slice(0, 18)
      .map(([k, v]) => [truncate(k, 48), truncate(v, 120)]);
    if (entries.length > 0) {
      compactDetails = Object.fromEntries(entries);
    }
  }

  return stripUndefined({
    employeeId,
    username: truncate(u.username || employeeId, 100),
    fullName: truncate(u.fullName || '', 200),
    email: truncate(u.email || '', 200),
    mobile: truncate(u.mobile || '', 64),
    designation: truncate(u.designation || '', 200),
    userType: u.userType,
    ...(u.userTypeLabel ? { userTypeLabel: truncate(u.userTypeLabel, 120) } : {}),
    ...(u.location ? { location: truncate(u.location, 200) } : {}),
    ...(u.store ? { store: truncate(u.store, 200) } : {}),
    ...(u.vehicleNumber ? { vehicleNumber: truncate(u.vehicleNumber, 80) } : {}),
    ...(u.vehicleType ? { vehicleType: truncate(u.vehicleType, 100) } : {}),
    ...(u.licenseNumber ? { licenseNumber: truncate(u.licenseNumber, 100) } : {}),
    ...(u.notes ? { notes: truncate(u.notes, 300) } : {}),
    ...(compactDetails ? { sheetDetails: compactDetails } : {}),
    isActive: Boolean(u.isActive),
  });
}

function toCompactStorePayload(s: StoreItem): Record<string, unknown> {
  return stripUndefined({
    id: truncate(s.id, 64),
    name: truncate(s.name, 200),
    ...(s.brand ? { brand: truncate(s.brand, 120) } : {}),
    ...(s.storeLocation ? { storeLocation: truncate(s.storeLocation, 200) } : {}),
    ...(s.status ? { status: truncate(s.status, 40) } : {}),
    ...(s.email ? { email: truncate(s.email, 200) } : {}),
    ...(s.mobile ? { mobile: truncate(s.mobile, 64) } : {}),
  });
}

// Split compact users into <= 580 KB chunks (typically 1 single doc for 500-1000 employees!)
function chunkRosterPayloads(items: Record<string, unknown>[]): Record<string, unknown>[][] {
  const MAX_CHUNK_BYTES = 580 * 1024;
  const chunks: Record<string, unknown>[][] = [];
  let current: Record<string, unknown>[] = [];
  let currentSize = 0;

  for (const item of items) {
    const size = JSON.stringify(item).length + 2;
    if (
      current.length > 0 &&
      (currentSize + size > MAX_CHUNK_BYTES || current.length >= 1000)
    ) {
      chunks.push(current);
      current = [];
      currentSize = 0;
    }
    current.push(item);
    currentSize += size;
    if (chunks.length >= 9 && current.length >= 1000) break;
  }
  if (current.length > 0) chunks.push(current);
  return chunks.slice(0, 10);
}

/**
 * Atomic, quota-efficient save for Google Sheets import -> Firebase Firestore.
 * Packs ALL stores into 1 doc, ALL locations into 1 doc, and ALL users into 1-2 docs (no passwords),
 * plus updates the single lightweight `settings/meta` version manifest.
 */
export async function saveMasterBundleToFirestore(params: {
  stores?: StoreItem[];
  locations?: string[];
  users?: PortalUser[];
  sheetSettings?: {
    publicSheetUrl?: string;
    usersSheetUrl?: string;
    storesTab?: string;
    usersTab?: string;
  };
}): Promise<CloudSettingsMeta> {
  const nowIso = new Date().toISOString();
  const metaPatch: Record<string, unknown> = {
    updatedAt: nowIso,
  };

  try {
    const batch = writeBatch(db);

    if (params.sheetSettings) {
      metaPatch.publicSheetUrl = truncate(params.sheetSettings.publicSheetUrl || '', 600);
      metaPatch.usersSheetUrl = truncate(params.sheetSettings.usersSheetUrl || '', 600);
      metaPatch.storesTab = truncate(params.sheetSettings.storesTab || '', 120);
      metaPatch.usersTab = truncate(params.sheetSettings.usersTab || '', 120);
    }

    if (params.stores && params.stores.length > 0) {
      const compactStores = params.stores.slice(0, 1000).map(toCompactStorePayload);
      batch.set(doc(db, 'settings', 'stores'), {
        items: compactStores,
        updatedAt: nowIso,
      });
      metaPatch.storesUpdatedAt = nowIso;
      metaPatch.storesCount = compactStores.length;
    }

    if (params.locations && params.locations.length > 0) {
      const compactLocs = params.locations.slice(0, 1000).map((l) => truncate(l, 200));
      batch.set(doc(db, 'settings', 'locations'), {
        items: compactLocs,
        updatedAt: nowIso,
      });
      metaPatch.locationsUpdatedAt = nowIso;
      metaPatch.locationsCount = compactLocs.length;
    }

    if (params.users && params.users.length > 0) {
      const compactUsers = params.users.slice(0, 5000).map(toCompactRosterPayload);
      const chunks = chunkRosterPayloads(compactUsers);
      chunks.forEach((chunkItems, idx) => {
        batch.set(doc(db, 'settings', `users_roster_${idx}`), {
          items: chunkItems,
          updatedAt: nowIso,
        });
      });
      metaPatch.usersUpdatedAt = nowIso;
      metaPatch.usersChunks = chunks.length;
      metaPatch.usersCount = compactUsers.length;
    }

    batch.set(doc(db, 'settings', 'meta'), stripUndefined(metaPatch), { merge: true });
    await batch.commit();

    return metaPatch as unknown as CloudSettingsMeta;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/meta');
  }
}

export async function saveLocationsOnlyToFirestore(locations: string[]): Promise<string> {
  const nowIso = new Date().toISOString();
  try {
    const compactLocs = locations.slice(0, 1000).map((l) => truncate(l, 200));
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'locations'), {
      items: compactLocs,
      updatedAt: nowIso,
    });
    batch.set(
      doc(db, 'settings', 'meta'),
      {
        locationsUpdatedAt: nowIso,
        locationsCount: compactLocs.length,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    await batch.commit();
    return nowIso;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/locations');
  }
}

export async function saveUsersRosterPackedToFirestore(users: PortalUser[]): Promise<string> {
  const nowIso = new Date().toISOString();
  try {
    const compactUsers = users.slice(0, 5000).map(toCompactRosterPayload);
    const chunks = chunkRosterPayloads(compactUsers);
    const batch = writeBatch(db);
    chunks.forEach((chunkItems, idx) => {
      batch.set(doc(db, 'settings', `users_roster_${idx}`), {
        items: chunkItems,
        updatedAt: nowIso,
      });
    });
    batch.set(
      doc(db, 'settings', 'meta'),
      {
        usersUpdatedAt: nowIso,
        usersChunks: chunks.length,
        usersCount: compactUsers.length,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    await batch.commit();
    return nowIso;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/users_roster_0');
  }
}

export interface LocalMasterVersions {
  storesUpdatedAt?: string;
  locationsUpdatedAt?: string;
  usersUpdatedAt?: string;
}

export interface SmartMasterLoadResult {
  meta: CloudSettingsMeta | null;
  stores?: StoreItem[];
  locations?: string[];
  users?: PortalUser[];
  readsUsed: number;
}

/**
 * Quota-optimal startup loader:
 * 1) Reads ONLY `settings/meta` (1 single read!).
 * 2) Compares timestamps against locally cached versions.
 * 3) Fetches `stores`, `locations`, or `users_roster_0..N` ONLY if changed (0 extra reads for repeat visits!).
 * 4) If `settings/meta` does not exist yet (legacy migration), checks old `settings/sheets` once.
 */
export async function fetchMasterDataIfChanged(
  localVersions: LocalMasterVersions
): Promise<SmartMasterLoadResult> {
  let readsUsed = 0;
  try {
    const metaSnap = await getDoc(doc(db, 'settings', 'meta'));
    readsUsed += 1;

    if (!metaSnap.exists()) {
      // One-time legacy fallback if admin previously saved to old settings/sheets
      const [legacySheetsSnap, legacyStoresSnap, legacyLocsSnap] = await Promise.all([
        getDoc(doc(db, 'settings', 'sheets')),
        getDoc(doc(db, 'settings', 'stores')),
        getDoc(doc(db, 'settings', 'locations')),
      ]);
      readsUsed += 3;

      const legacyUsersSnap = await getDocs(
        query(collection(db, 'users_roster'), limit(1000))
      );
      readsUsed += legacyUsersSnap.size;

      const legacyStores = legacyStoresSnap.exists()
        ? ((legacyStoresSnap.data().items as StoreItem[]) || [])
        : undefined;
      const legacyLocs = legacyLocsSnap.exists()
        ? ((legacyLocsSnap.data().items as string[]) || [])
        : undefined;
      const legacyUsers =
        legacyUsersSnap.size > 0
          ? legacyUsersSnap.docs.map((d) => d.data() as PortalUser)
          : undefined;
      const legacySheets = legacySheetsSnap.exists()
        ? (legacySheetsSnap.data() as Partial<CloudSettingsMeta>)
        : null;

      return {
        meta: legacySheets
          ? {
              publicSheetUrl: legacySheets.publicSheetUrl,
              usersSheetUrl: legacySheets.usersSheetUrl,
              storesTab: legacySheets.storesTab,
              usersTab: legacySheets.usersTab,
              updatedAt: legacySheets.updatedAt || new Date().toISOString(),
            }
          : null,
        stores: legacyStores,
        locations: legacyLocs,
        users: legacyUsers,
        readsUsed,
      };
    }

    const meta = metaSnap.data() as CloudSettingsMeta;
    const tasks: Promise<void>[] = [];
    let stores: StoreItem[] | undefined;
    let locations: string[] | undefined;
    let users: PortalUser[] | undefined;

    if (meta.storesUpdatedAt && meta.storesUpdatedAt !== localVersions.storesUpdatedAt) {
      tasks.push(
        getDoc(doc(db, 'settings', 'stores')).then((snap) => {
          readsUsed += 1;
          if (snap.exists()) {
            stores = (snap.data().items as StoreItem[]) || [];
          }
        })
      );
    }

    if (
      meta.locationsUpdatedAt &&
      meta.locationsUpdatedAt !== localVersions.locationsUpdatedAt
    ) {
      tasks.push(
        getDoc(doc(db, 'settings', 'locations')).then((snap) => {
          readsUsed += 1;
          if (snap.exists()) {
            locations = (snap.data().items as string[]) || [];
          }
        })
      );
    }

    if (meta.usersUpdatedAt && meta.usersUpdatedAt !== localVersions.usersUpdatedAt) {
      const chunkCount = Math.max(1, Math.min(10, Number(meta.usersChunks) || 1));
      tasks.push(
        Promise.all(
          Array.from({ length: chunkCount }, (_, idx) =>
            getDoc(doc(db, 'settings', `users_roster_${idx}`))
          )
        ).then((snaps) => {
          readsUsed += snaps.length;
          const merged: PortalUser[] = [];
          snaps.forEach((snap) => {
            if (snap.exists()) {
              const items = (snap.data().items as PortalUser[]) || [];
              merged.push(...items);
            }
          });
          if (merged.length > 0) {
            users = merged;
          }
        })
      );
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }

    return { meta, stores, locations, users, readsUsed };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/meta');
  }
}

export interface CloudUserCredential {
  employeeId: string;
  passwordHash: string;
  passwordSalt: string;
  passwordChanged: boolean;
  email?: string;
  mobile?: string;
  updatedAt: string;
}

function normalizeCredentialDocId(employeeId: string): string {
  const cleaned = String(employeeId ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const stripped = cleaned.replace(/^0+/, '');
  return sanitizeId(stripped || cleaned).slice(0, 64);
}

/**
 * Fetches a single user's permanent password credential from Firestore (1 single read).
 * Queries the server when online so password changes made on any device take effect immediately,
 * falling back to local IndexedDB cache when offline.
 */
export async function fetchUserCredentialFromFirestore(
  employeeId: string
): Promise<CloudUserCredential | null> {
  const cleanId = normalizeCredentialDocId(employeeId);
  const path = `user_credentials/${cleanId}`;
  const docRef = doc(db, 'user_credentials', cleanId);
  try {
    const snap = await getDocFromServer(docRef);
    return snap.exists() ? (snap.data() as CloudUserCredential) : null;
  } catch {
    try {
      const cached = await getDoc(docRef);
      return cached.exists() ? (cached.data() as CloudUserCredential) : null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }
}

/**
 * Permanently saves a user's salted SHA-256 password hash to Firestore so
 * their chosen password persists across every device and browser.
 */
export async function saveUserCredentialPasswordToFirestore(params: {
  employeeId: string;
  passwordHash: string;
  passwordSalt: string;
  email?: string;
  mobile?: string;
}): Promise<string> {
  const cleanId = normalizeCredentialDocId(params.employeeId);
  const path = `user_credentials/${cleanId}`;
  const nowIso = new Date().toISOString();
  const payload = stripUndefined({
    employeeId: cleanId,
    passwordHash: params.passwordHash,
    passwordSalt: params.passwordSalt.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
    passwordChanged: true,
    ...(params.email ? { email: truncate(params.email, 200) } : {}),
    ...(params.mobile ? { mobile: truncate(params.mobile, 64) } : {}),
    updatedAt: nowIso,
  });
  try {
    await setDoc(doc(db, 'user_credentials', cleanId), payload, { merge: true });
    return nowIso;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Syncs self-updated Email ID / Phone Number into the user's Firestore credential record (if it exists).
 */
export async function patchUserCredentialContactInFirestore(
  employeeId: string,
  contact: { email?: string; mobile?: string }
): Promise<void> {
  const cleanId = normalizeCredentialDocId(employeeId);
  const path = `user_credentials/${cleanId}`;
  const docRef = doc(db, 'user_credentials', cleanId);
  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) return;
    const nowIso = new Date().toISOString();
    await updateDoc(
      docRef,
      stripUndefined({
        ...(contact.email !== undefined ? { email: truncate(contact.email, 200) } : {}),
        ...(contact.mobile !== undefined ? { mobile: truncate(contact.mobile, 64) } : {}),
        updatedAt: nowIso,
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Resets a user back to default `<Employee Number>123` + mandatory reset on next login.
 */
export async function deleteUserCredentialFromFirestore(employeeId: string): Promise<void> {
  const cleanId = normalizeCredentialDocId(employeeId);
  const path = `user_credentials/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'user_credentials', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

