import {
  MovementTicket,
  TicketTaskKey,
  TaskConfirmation,
  UserSession,
} from '../types';
import { normalizeEmpNumber } from './authService';

function normText(value?: string): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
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
 * Checks whether the logged-in user belongs to a given store / location.
 */
export function doesSessionMatchStore(session: UserSession, targetStore?: string): boolean {
  const target = normText(targetStore);
  if (!target) return false;
  const userStore = normText(session.store);
  const userLocation = normText(session.location);

  if (userStore && userStore === target) return true;
  if (userLocation && userLocation === target) return true;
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

export function isSessionOriginOwner(session: UserSession, ticket: MovementTicket): boolean {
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
  return doesSessionMatchStore(session, ticket.origin);
}

export function isSessionOriginFacOwner(session: UserSession, ticket: MovementTicket): boolean {
  const { originFac } = getTicketFacStores(ticket);
  if (!originFac) return false;
  if (
    ticket.originHandover?.employeeId &&
    normalizeEmpNumber(ticket.originHandover.employeeId) === normalizeEmpNumber(session.employeeId)
  ) {
    return true;
  }
  return doesSessionMatchStore(session, originFac);
}

export function isSessionDestFacOwner(session: UserSession, ticket: MovementTicket): boolean {
  const { destFac } = getTicketFacStores(ticket);
  if (!destFac) return false;
  if (
    ticket.destHandover?.employeeId &&
    normalizeEmpNumber(ticket.destHandover.employeeId) === normalizeEmpNumber(session.employeeId)
  ) {
    return true;
  }
  return doesSessionMatchStore(session, destFac);
}

export function isSessionDestinationOwner(session: UserSession, ticket: MovementTicket): boolean {
  if (
    ticket.destinationEmployee?.employeeId &&
    normalizeEmpNumber(ticket.destinationEmployee.employeeId) === normalizeEmpNumber(session.employeeId)
  ) {
    return true;
  }
  return doesSessionMatchStore(session, ticket.destination);
}

/**
 * Checks if a user is involved in a ticket in ANY capacity (for visibility & all_involved notifications).
 */
export function isSessionInvolvedInTicket(session: UserSession, ticket: MovementTicket): boolean {
  if (session.role === 'admin') return true;
  return (
    isSessionOriginOwner(session, ticket) ||
    isSessionOriginFacOwner(session, ticket) ||
    isSessionAssignedDriver(session, ticket) ||
    isSessionDestFacOwner(session, ticket) ||
    isSessionDestinationOwner(session, ticket)
  );
}

/**
 * STRICT task ownership check: ONLY the owner of a specific task can confirm/approve it.
 */
export function canSessionConfirmTask(
  session: UserSession,
  ticket: MovementTicket,
  taskKey: TicketTaskKey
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
      return isSessionOriginFacOwner(session, ticket);
    case 'pickupStoreConfirmed':
      if (!ticket.assignedDriver) return false;
      // When Origin Fac. Store is involved, Origin Fac. Store hands over to Driver; otherwise Origin Store does
      return originFac
        ? isSessionOriginFacOwner(session, ticket)
        : isSessionOriginOwner(session, ticket);
    case 'pickupDriverConfirmed':
      if (!ticket.assignedDriver) return false;
      return isSessionAssignedDriver(session, ticket);
    case 'driverDelivered':
      if (!ticket.assignedDriver) return false;
      return isSessionAssignedDriver(session, ticket);
    case 'destFacReceived':
      return isSessionDestFacOwner(session, ticket);
    case 'destFacDeliveredToFinal':
      return isSessionDestFacOwner(session, ticket);
    case 'destFinalReceived':
      return isSessionDestinationOwner(session, ticket);
    default:
      return false;
  }
}

/**
 * Only the Origin Store owner can cancel an open shipment.
 */
export function canSessionCancelTicket(session: UserSession, ticket: MovementTicket): boolean {
  if (
    ticket.status === 'completed' ||
    ticket.workflowStage === 'closed' ||
    ticket.status === 'cancelled' ||
    ticket.status === 'rejected'
  ) {
    return false;
  }
  return isSessionOriginOwner(session, ticket);
}

/**
 * Only the Origin Store owner can re-open a cancelled shipment.
 */
export function canSessionReopenTicket(session: UserSession, ticket: MovementTicket): boolean {
  if (ticket.status !== 'cancelled') return false;
  return isSessionOriginOwner(session, ticket);
}

export interface WorkflowTaskView {
  key: TicketTaskKey | 'assign_driver';
  group: 'Origin Handover' | 'Driver Assignment' | 'Physical Goods Collection' | 'Facilitating Store Delivery' | 'Delivery Confirmation';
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
  session: UserSession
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
        : 'Receive at Facilitating Store (Origin)',
      ownerRole: 'Facilitating Store (Origin)',
      ownerLabel: originFac,
      actionLabel: 'Confirm Goods Receipt',
      notePlaceholder: 'Optional note / carton condition...',
      isCompleted: done,
      isUnlocked: isActive && !done,
      canAct: isActive && !done && canSessionConfirmTask(session, ticket, 'originFacReceived'),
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
    title: hasDriver ? `Driver Assigned — ${ticket.assignedDriver}` : 'Assign Driver',
    ownerRole: 'Admin',
    ownerLabel: 'Admin',
    actionLabel: 'Assign Driver (Admin)',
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

  // 3. Dual Confirmation: Physical Goods Collection (opens as soon as driver is assigned)
  const pickupStoreOwnerRole = originFac ? 'Facilitating Store (Origin)' : 'Origin Store';
  const pickupStoreOwnerLabel = originFac || ticket.origin;
  const storePickupDone = Boolean(c.pickupStoreConfirmed?.confirmed);
  const driverPickupDone = Boolean(c.pickupDriverConfirmed?.confirmed);

  tasks.push({
    key: 'pickupStoreConfirmed',
    group: 'Physical Goods Collection',
    title: storePickupDone ? 'Goods Collected by Driver' : 'Confirm Driver Collection',
    ownerRole: pickupStoreOwnerRole,
    ownerLabel: pickupStoreOwnerLabel,
    actionLabel: 'Confirm Goods Collection',
    notePlaceholder: 'Remarks / seal / carton note...',
    isCompleted: storePickupDone,
    isUnlocked: isActive && hasDriver && !storePickupDone,
    canAct:
      isActive &&
      hasDriver &&
      !storePickupDone &&
      canSessionConfirmTask(session, ticket, 'pickupStoreConfirmed'),
    confirmation: c.pickupStoreConfirmed,
  });

  tasks.push({
    key: 'pickupDriverConfirmed',
    group: 'Physical Goods Collection',
    title: driverPickupDone ? 'Goods Received by Driver' : 'Confirm Goods Pickup',
    ownerRole: 'Driver',
    ownerLabel: ticket.assignedDriver || 'Driver not assigned',
    actionLabel: 'Confirm Goods Pickup',
    notePlaceholder: 'Driver pickup note / remarks...',
    isCompleted: driverPickupDone,
    isUnlocked: isActive && hasDriver && !driverPickupDone,
    canAct:
      isActive &&
      hasDriver &&
      !driverPickupDone &&
      canSessionConfirmTask(session, ticket, 'pickupDriverConfirmed'),
    confirmation: c.pickupDriverConfirmed,
  });

  // 4. Delivery Tasks (with or without Destination Facilitating Store)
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
        : `Deliver Goods to ${destFac}`,
      ownerRole: 'Driver',
      ownerLabel: ticket.assignedDriver || 'Driver not assigned',
      actionLabel: 'Confirm Goods Delivery',
      notePlaceholder: 'Driver delivery note / remarks...',
      isCompleted: driverDelivDone,
      isUnlocked: isActive && pickupAnyConfirmed && !driverDelivDone,
      canAct:
        isActive &&
        pickupAnyConfirmed &&
        !driverDelivDone &&
        canSessionConfirmTask(session, ticket, 'driverDelivered'),
      confirmation: c.driverDelivered,
    });

    tasks.push({
      key: 'destFacReceived',
      group: 'Facilitating Store Delivery',
      title: destFacRecDone
        ? 'Goods Received at Facilitating Store'
        : 'Receive Goods at Facilitating Store',
      ownerRole: 'Facilitating Store (Dest.)',
      ownerLabel: destFac,
      actionLabel: 'Confirm Goods Receipt',
      notePlaceholder: 'Receiving condition / note...',
      isCompleted: destFacRecDone,
      isUnlocked: isActive && pickupAnyConfirmed && !destFacRecDone,
      canAct:
        isActive &&
        pickupAnyConfirmed &&
        !destFacRecDone &&
        canSessionConfirmTask(session, ticket, 'destFacReceived'),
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

    tasks.push({
      key: 'destFacDeliveredToFinal',
      group: 'Delivery Confirmation',
      title: destFacDelivDone
        ? `Delivered to Final Destination (${ticket.destination})`
        : `Deliver to Final Destination (${ticket.destination})`,
      ownerRole: 'Facilitating Store (Dest.)',
      ownerLabel: destFac,
      actionLabel: 'Confirm Final Delivery',
      notePlaceholder: 'Final drop-off note / remarks...',
      isCompleted: destFacDelivDone,
      isUnlocked: isActive && (destFacRecDone || driverDelivDone) && !destFacDelivDone,
      canAct:
        isActive &&
        (destFacRecDone || driverDelivDone) &&
        !destFacDelivDone &&
        canSessionConfirmTask(session, ticket, 'destFacDeliveredToFinal'),
      confirmation: c.destFacDeliveredToFinal,
    });

    tasks.push({
      key: 'destFinalReceived',
      group: 'Delivery Confirmation',
      title: destFinalDone
        ? 'Goods Received (Final POD)'
        : 'Confirm Goods Receipt (Final POD)',
      ownerRole: 'Final Destination',
      ownerLabel: ticket.destination,
      actionLabel: 'Confirm Goods Receipt',
      notePlaceholder: 'POD note / remarks...',
      isCompleted: destFinalDone,
      isUnlocked:
        isActive && (destFacDelivDone || destFacRecDone || driverDelivDone) && !destFinalDone,
      canAct:
        isActive &&
        (destFacDelivDone || destFacRecDone || driverDelivDone) &&
        !destFinalDone &&
        canSessionConfirmTask(session, ticket, 'destFinalReceived'),
      confirmation: c.destFinalReceived,
    });
  } else {
    tasks.push({
      key: 'driverDelivered',
      group: 'Delivery Confirmation',
      title: driverDelivDone
        ? `Goods Delivered to ${ticket.destination}`
        : `Deliver Goods to ${ticket.destination}`,
      ownerRole: 'Driver',
      ownerLabel: ticket.assignedDriver || 'Driver not assigned',
      actionLabel: 'Confirm Goods Delivery',
      notePlaceholder: 'Driver delivery note / remarks...',
      isCompleted: driverDelivDone,
      isUnlocked: isActive && pickupAnyConfirmed && !driverDelivDone,
      canAct:
        isActive &&
        pickupAnyConfirmed &&
        !driverDelivDone &&
        canSessionConfirmTask(session, ticket, 'driverDelivered'),
      confirmation: c.driverDelivered,
    });

    tasks.push({
      key: 'destFinalReceived',
      group: 'Delivery Confirmation',
      title: destFinalDone
        ? 'Goods Received at Final Destination'
        : 'Confirm Goods Receipt (POD)',
      ownerRole: 'Final Destination',
      ownerLabel: ticket.destination,
      actionLabel: 'Confirm Goods Receipt',
      notePlaceholder: 'POD note / remarks...',
      isCompleted: destFinalDone,
      isUnlocked: isActive && pickupAnyConfirmed && !destFinalDone,
      canAct:
        isActive &&
        pickupAnyConfirmed &&
        !destFinalDone &&
        canSessionConfirmTask(session, ticket, 'destFinalReceived'),
      confirmation: c.destFinalReceived,
    });
  }

  return tasks;
}
