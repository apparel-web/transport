import {
  MovementTicket,
  TicketTaskKey,
  TaskConfirmation,
  UserSession,
  StoreItem,
} from '../types';
import { normalizeEmpNumber } from './authService';

function normText(value?: string): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function normCompact(value?: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '');
}

function collectSessionStoreCandidates(session: UserSession): string[] {
  const candidates: string[] = [];
  if (session.store?.trim()) candidates.push(session.store.trim());
  if (session.location?.trim()) candidates.push(session.location.trim());
  if (session.sheetDetails) {
    Object.entries(session.sheetDetails).forEach(([k, v]) => {
      if (
        typeof v === 'string' &&
        v.trim() &&
        /store|location|branch|outlet|site|mall|showroom/i.test(k)
      ) {
        candidates.push(v.trim());
      }
    });
  }
  return Array.from(new Set(candidates));
}

export function getTicketFacStores(ticket: MovementTicket): {
  originFac: string;
  destFac: string;
} {
  let originFac = '';
  if (ticket.useOriginFacilitating && ticket.originFacilitatingStore?.trim()) {
    originFac = ticket.originFacilitatingStore.trim();
  } else if (
    ticket.useOriginFacilitating === undefined &&
    ticket.useFacilitatingStore === true &&
    ticket.store?.trim()
  ) {
    originFac = ticket.store.trim();
  }

  const destFac =
    ticket.useDestFacilitating && ticket.destFacilitatingStore?.trim()
      ? ticket.destFacilitatingStore.trim()
      : '';

  return { originFac, destFac };
}

/**
 * Checks whether the logged-in user belongs to a given store / location,
 * including Store Contacts catalog (Brand + Store Location -> Store Name) and Excel sheetDetails.
 */
export function doesSessionMatchStore(
  session: UserSession,
  targetStore?: string,
  stores?: StoreItem[]
): boolean {
  const target = normText(targetStore);
  if (!target) return false;
  const targetCompact = normCompact(targetStore);

  const candidates = collectSessionStoreCandidates(session);
  for (const cand of candidates) {
    if (normText(cand) === target) return true;
    if (targetCompact && normCompact(cand) === targetCompact) return true;
  }

  if (stores && stores.length > 0) {
    const matchedCatalog = stores.find(
      (s) =>
        normText(s.name) === target ||
        (targetCompact && normCompact(s.name) === targetCompact)
    );
    if (matchedCatalog) {
      const catLoc = normText(matchedCatalog.storeLocation);
      const catBrand = normText(matchedCatalog.brand);
      const catCode = normText(matchedCatalog.code);
      const userStore = normText(session.store);
      const userLoc = normText(session.location);

      if (catCode && candidates.some((c) => normText(c) === catCode)) {
        return true;
      }
      if (catLoc) {
        const hasLocMatch = candidates.some((c) => normText(c) === catLoc);
        if (hasLocMatch) {
          if (!catBrand || !userStore || userStore === catBrand || userStore === target || userLoc === target) {
            return true;
          }
          const hasBrandMatch = candidates.some((c) => normText(c) === catBrand);
          if (hasBrandMatch) return true;
        }
      }
    }
  }

  return false;
}

export function isSessionAssignedDriver(session: UserSession, ticket: MovementTicket): boolean {
  if (!ticket.assignedDriver && !ticket.assignedDriverEmployeeId) return false;
  if (
    ticket.assignedDriverEmployeeId &&
    normalizeEmpNumber(ticket.assignedDriverEmployeeId) === normalizeEmpNumber(session.employeeId)
  ) {
    return true;
  }
  if (
    ticket.assignedDriver &&
    normText(ticket.assignedDriver) === normText(session.fullName)
  ) {
    return true;
  }
  return false;
}

export function isSessionOriginOwner(
  session: UserSession,
  ticket: MovementTicket,
  stores?: StoreItem[]
): boolean {
  const empKey = normalizeEmpNumber(session.employeeId);
  if (
    ticket.createdByEmployeeId &&
    normalizeEmpNumber(ticket.createdByEmployeeId) === empKey
  ) {
    return true;
  }
  if (ticket.createdBy && normText(ticket.createdBy) === normText(session.fullName)) {
    return true;
  }
  if (
    ticket.originEmployee?.employeeId &&
    normalizeEmpNumber(ticket.originEmployee.employeeId) === empKey
  ) {
    return true;
  }
  return doesSessionMatchStore(session, ticket.origin, stores);
}

export function isSessionOriginFacOwner(
  session: UserSession,
  ticket: MovementTicket,
  stores?: StoreItem[]
): boolean {
  const { originFac } = getTicketFacStores(ticket);
  if (!originFac) return false;
  if (
    ticket.originHandover?.employeeId &&
    normalizeEmpNumber(ticket.originHandover.employeeId) === normalizeEmpNumber(session.employeeId)
  ) {
    return true;
  }
  return doesSessionMatchStore(session, originFac, stores);
}

export function isSessionDestFacOwner(
  session: UserSession,
  ticket: MovementTicket,
  stores?: StoreItem[]
): boolean {
  const { destFac } = getTicketFacStores(ticket);
  if (!destFac) return false;
  if (
    ticket.destHandover?.employeeId &&
    normalizeEmpNumber(ticket.destHandover.employeeId) === normalizeEmpNumber(session.employeeId)
  ) {
    return true;
  }
  return doesSessionMatchStore(session, destFac, stores);
}

export function isSessionDestinationOwner(
  session: UserSession,
  ticket: MovementTicket,
  stores?: StoreItem[]
): boolean {
  if (
    ticket.destinationEmployee?.employeeId &&
    normalizeEmpNumber(ticket.destinationEmployee.employeeId) === normalizeEmpNumber(session.employeeId)
  ) {
    return true;
  }
  return doesSessionMatchStore(session, ticket.destination, stores);
}

/**
 * Checks if a user is involved in a ticket in ANY capacity (for visibility & all_involved notifications).
 */
export function isSessionInvolvedInTicket(
  session: UserSession,
  ticket: MovementTicket,
  stores?: StoreItem[]
): boolean {
  if (session.role === 'admin') return true;
  return (
    isSessionOriginOwner(session, ticket, stores) ||
    isSessionOriginFacOwner(session, ticket, stores) ||
    isSessionAssignedDriver(session, ticket) ||
    isSessionDestFacOwner(session, ticket, stores) ||
    isSessionDestinationOwner(session, ticket, stores)
  );
}

/**
 * STRICT task ownership check: ONLY the owner of a specific task can confirm/approve it.
 */
export function canSessionConfirmTask(
  session: UserSession,
  ticket: MovementTicket,
  taskKey: TicketTaskKey,
  stores?: StoreItem[]
): boolean {
  if (
    ticket.status === 'rejected' ||
    ticket.status === 'cancelled' ||
    ticket.status === 'completed' ||
    ticket.workflowStage === 'closed'
  ) {
    return false;
  }
  const { originFac } = getTicketFacStores(ticket);
  switch (taskKey) {
    case 'originFacReceived':
      return isSessionOriginFacOwner(session, ticket, stores);
    case 'pickupStoreConfirmed':
      if (!ticket.assignedDriver) return false;
      // When Origin Fac. Store is involved, Origin Fac. Store confirms collection; otherwise Origin Store does
      return originFac
        ? isSessionOriginFacOwner(session, ticket, stores)
        : isSessionOriginOwner(session, ticket, stores);
    case 'pickupDriverConfirmed':
      if (!ticket.assignedDriver) return false;
      return isSessionAssignedDriver(session, ticket);
    case 'driverDelivered':
      if (!ticket.assignedDriver) return false;
      return isSessionAssignedDriver(session, ticket);
    case 'destFacReceived':
      return isSessionDestFacOwner(session, ticket, stores);
    case 'destFacDeliveredToFinal':
      return isSessionDestFacOwner(session, ticket, stores);
    case 'destFinalReceived':
      return isSessionDestinationOwner(session, ticket, stores);
    default:
      return false;
  }
}

/**
 * Only the Origin Store owner can cancel an open shipment.
 */
export function canSessionCancelTicket(
  session: UserSession,
  ticket: MovementTicket,
  stores?: StoreItem[]
): boolean {
  if (
    ticket.status === 'completed' ||
    ticket.workflowStage === 'closed' ||
    ticket.status === 'cancelled' ||
    ticket.status === 'rejected'
  ) {
    return false;
  }
  return isSessionOriginOwner(session, ticket, stores);
}

/**
 * Only the Origin Store owner can re-open a cancelled shipment.
 */
export function canSessionReopenTicket(
  session: UserSession,
  ticket: MovementTicket,
  stores?: StoreItem[]
): boolean {
  if (ticket.status !== 'cancelled') return false;
  return isSessionOriginOwner(session, ticket, stores);
}

export interface WorkflowTaskView {
  key: TicketTaskKey | 'assign_driver';
  group:
    | 'Origin Handover'
    | 'Driver Assignment'
    | 'Physical Goods Collection'
    | 'Facilitating Store Delivery'
    | 'Delivery Confirmation';
  title: string;
  ownerRole: string;
  ownerLabel: string;
  actionLabel: string;
  notePlaceholder: string;
  isCompleted: boolean;
  isUnlocked: boolean;
  canAct: boolean;
  confirmation?: TaskConfirmation;
}

/**
 * Returns the complete ordered task checklist for a ticket with strict per-task ownership.
 */
export function getTicketWorkflowTasks(
  ticket: MovementTicket,
  session: UserSession,
  stores?: StoreItem[]
): WorkflowTaskView[] {
  const { originFac, destFac } = getTicketFacStores(ticket);
  const c = ticket.taskConfirmations || {};
  const isClosed = ticket.workflowStage === 'closed' || ticket.status === 'completed';
  const isRejected = ticket.status === 'rejected' || ticket.status === 'cancelled';
  const isActive = !isClosed && !isRejected;
  const hasDriver = Boolean(ticket.assignedDriver);
  const pickupAnyConfirmed =
    Boolean(c.pickupStoreConfirmed?.confirmed) ||
    Boolean(c.pickupDriverConfirmed?.confirmed) ||
    ticket.workflowStage === 'collected_by_driver' ||
    ticket.workflowStage === 'dropoff_facilitating' ||
    ticket.workflowStage === 'pod_pending' ||
    isClosed;

  const tasks: WorkflowTaskView[] = [];

  // 1. Optional Origin Facilitating Store receipt from Origin
  if (originFac) {
    const done = Boolean(c.originFacReceived?.confirmed || ticket.originHandover);
    tasks.push({
      key: 'originFacReceived',
      group: 'Origin Handover',
      title: done
        ? 'Received at Facilitating Store (Origin)'
        : 'Receive Goods at Facilitating Store (Origin)',
      ownerRole: 'Facilitating Store (Origin)',
      ownerLabel: originFac,
      actionLabel: 'Okay / Approve Receipt',
      notePlaceholder: 'Add remarks / carton condition...',
      isCompleted: done,
      isUnlocked: isActive && !done,
      canAct: isActive && !done && canSessionConfirmTask(session, ticket, 'originFacReceived', stores),
      confirmation:
        c.originFacReceived ||
        (ticket.originHandover
          ? {
              confirmed: true,
              confirmedAt: ticket.originHandover.handedOverAt,
              confirmedByName: ticket.originHandover.fullName,
              confirmedByEmployeeId: ticket.originHandover.employeeId,
            }
          : undefined),
    });
  }

  // 2. Admin Driver Assignment (read-only status in checklist; actual dropdown in Admin Tickets)
  tasks.push({
    key: 'assign_driver',
    group: 'Driver Assignment',
    title: hasDriver ? `Driver Assigned — ${ticket.assignedDriver}` : 'Assign Driver (Admin)',
    ownerRole: 'Admin',
    ownerLabel: 'Admin',
    actionLabel: 'Assign Driver',
    notePlaceholder: '',
    isCompleted: hasDriver,
    isUnlocked: isActive && !hasDriver,
    canAct: false,
    confirmation: hasDriver
      ? {
          confirmed: true,
          confirmedAt: ticket.createdAt,
          confirmedByName: ticket.assignedDriver || 'Driver',
        }
      : undefined,
  });

  // 3. Dual Confirmation: Physical Goods Collection (opens as soon as Driver is assigned)
  const pickupStoreOwnerRole = originFac ? 'Facilitating Store (Origin)' : 'Origin Store';
  const pickupStoreOwnerLabel = originFac || ticket.origin;
  const storePickupDone = Boolean(c.pickupStoreConfirmed?.confirmed);
  const driverPickupDone = Boolean(c.pickupDriverConfirmed?.confirmed);

  tasks.push({
    key: 'pickupStoreConfirmed',
    group: 'Physical Goods Collection',
    title: storePickupDone
      ? 'Goods Collected by Driver (Confirmed)'
      : 'Goods Collected by Driver',
    ownerRole: pickupStoreOwnerRole,
    ownerLabel: pickupStoreOwnerLabel,
    actionLabel: 'Okay / Confirm Goods Collected by Driver',
    notePlaceholder: 'Add collection remarks / notes...',
    isCompleted: storePickupDone,
    isUnlocked: isActive && hasDriver && !storePickupDone,
    canAct:
      isActive &&
      hasDriver &&
      !storePickupDone &&
      canSessionConfirmTask(session, ticket, 'pickupStoreConfirmed', stores),
    confirmation: c.pickupStoreConfirmed,
  });

  tasks.push({
    key: 'pickupDriverConfirmed',
    group: 'Physical Goods Collection',
    title: driverPickupDone ? 'Goods Received by Driver (Confirmed)' : 'Goods Received (Driver)',
    ownerRole: 'Driver',
    ownerLabel: ticket.assignedDriver || 'Driver not assigned',
    actionLabel: 'Okay / Confirm Goods Received',
    notePlaceholder: 'Add driver pickup remarks / notes...',
    isCompleted: driverPickupDone,
    isUnlocked: isActive && hasDriver && !driverPickupDone,
    canAct:
      isActive &&
      hasDriver &&
      !driverPickupDone &&
      canSessionConfirmTask(session, ticket, 'pickupDriverConfirmed', stores),
    confirmation: c.pickupDriverConfirmed,
  });

  // 4. Delivery Tasks (Branch A: with Destination Facilitating Store, Branch B: Direct)
  const driverDelivDone = Boolean(c.driverDelivered?.confirmed);
  const destFinalDone = Boolean(c.destFinalReceived?.confirmed || isClosed);

  if (destFac) {
    const destFacRecDone = Boolean(c.destFacReceived?.confirmed || ticket.destHandover);
    const destFacDelivDone = Boolean(c.destFacDeliveredToFinal?.confirmed);

    tasks.push({
      key: 'driverDelivered',
      group: 'Facilitating Store Delivery',
      title: driverDelivDone
        ? `Goods Delivered to ${destFac}`
        : `Goods Delivered to Facilitating Store (${destFac})`,
      ownerRole: 'Driver',
      ownerLabel: ticket.assignedDriver || 'Driver not assigned',
      actionLabel: 'Okay / Confirm Goods Delivered',
      notePlaceholder: 'Add driver delivery remarks / notes...',
      isCompleted: driverDelivDone,
      isUnlocked: isActive && pickupAnyConfirmed && !driverDelivDone,
      canAct:
        isActive &&
        pickupAnyConfirmed &&
        !driverDelivDone &&
        canSessionConfirmTask(session, ticket, 'driverDelivered', stores),
      confirmation: c.driverDelivered,
    });

    tasks.push({
      key: 'destFacReceived',
      group: 'Facilitating Store Delivery',
      title: destFacRecDone
        ? `Goods Received at Facilitating Store (${destFac})`
        : `Goods Received at Facilitating Store (${destFac})`,
      ownerRole: 'Facilitating Store (Dest.)',
      ownerLabel: destFac,
      actionLabel: 'Okay / Confirm Goods Received',
      notePlaceholder: 'Add receiving remarks / condition note...',
      isCompleted: destFacRecDone,
      isUnlocked: isActive && pickupAnyConfirmed && !destFacRecDone,
      canAct:
        isActive &&
        pickupAnyConfirmed &&
        !destFacRecDone &&
        canSessionConfirmTask(session, ticket, 'destFacReceived', stores),
      confirmation:
        c.destFacReceived ||
        (ticket.destHandover
          ? {
              confirmed: true,
              confirmedAt: ticket.destHandover.handedOverAt,
              confirmedByName: ticket.destHandover.fullName,
              confirmedByEmployeeId: ticket.destHandover.employeeId,
            }
          : undefined),
    });

    // Strict sequential gate: Facilitating Store delivers to Final Destination ONLY after confirming receipt
    tasks.push({
      key: 'destFacDeliveredToFinal',
      group: 'Delivery Confirmation',
      title: destFacDelivDone
        ? `Delivered to Final Location (${ticket.destination})`
        : `Deliver to Final Location (${ticket.destination})`,
      ownerRole: 'Facilitating Store (Dest.)',
      ownerLabel: destFac,
      actionLabel: 'Okay / Confirm Delivered to Final Location',
      notePlaceholder: 'Add final delivery remarks / notes...',
      isCompleted: destFacDelivDone,
      isUnlocked: isActive && destFacRecDone && !destFacDelivDone,
      canAct:
        isActive &&
        destFacRecDone &&
        !destFacDelivDone &&
        canSessionConfirmTask(session, ticket, 'destFacDeliveredToFinal', stores),
      confirmation: c.destFacDeliveredToFinal,
    });

    // Strict sequential gate: Final Destination confirms POD ONLY after Dest. Fac. Store delivers to Final Location
    tasks.push({
      key: 'destFinalReceived',
      group: 'Delivery Confirmation',
      title: destFinalDone
        ? `Goods Received at ${ticket.destination}`
        : `Goods Received (${ticket.destination})`,
      ownerRole: 'Final Destination',
      ownerLabel: ticket.destination,
      actionLabel: 'Okay / Confirm Goods Received',
      notePlaceholder: 'Add receiver POD remarks / notes...',
      isCompleted: destFinalDone,
      isUnlocked: isActive && destFacDelivDone && !destFinalDone,
      canAct:
        isActive &&
        destFacDelivDone &&
        !destFinalDone &&
        canSessionConfirmTask(session, ticket, 'destFinalReceived', stores),
      confirmation: c.destFinalReceived,
    });
  } else {
    tasks.push({
      key: 'driverDelivered',
      group: 'Delivery Confirmation',
      title: driverDelivDone
        ? `Goods Delivered to ${ticket.destination}`
        : `Goods Delivered (${ticket.destination})`,
      ownerRole: 'Driver',
      ownerLabel: ticket.assignedDriver || 'Driver not assigned',
      actionLabel: 'Okay / Confirm Goods Delivered',
      notePlaceholder: 'Add driver delivery remarks / notes...',
      isCompleted: driverDelivDone,
      isUnlocked: isActive && pickupAnyConfirmed && !driverDelivDone,
      canAct:
        isActive &&
        pickupAnyConfirmed &&
        !driverDelivDone &&
        canSessionConfirmTask(session, ticket, 'driverDelivered', stores),
      confirmation: c.driverDelivered,
    });

    tasks.push({
      key: 'destFinalReceived',
      group: 'Delivery Confirmation',
      title: destFinalDone
        ? `Goods Received at ${ticket.destination}`
        : `Goods Received (${ticket.destination})`,
      ownerRole: 'Final Destination',
      ownerLabel: ticket.destination,
      actionLabel: 'Okay / Confirm Goods Received',
      notePlaceholder: 'Add receiver remarks / notes...',
      isCompleted: destFinalDone,
      isUnlocked: isActive && pickupAnyConfirmed && !destFinalDone,
      canAct:
        isActive &&
        pickupAnyConfirmed &&
        !destFinalDone &&
        canSessionConfirmTask(session, ticket, 'destFinalReceived', stores),
      confirmation: c.destFinalReceived,
    });
  }

  return tasks;
}
