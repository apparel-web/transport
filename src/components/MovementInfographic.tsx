import React from 'react';
import {
  MovementTicket,
  StoreItem,
  WorkflowStage,
  HandoverDetails,
  PortalUser,
  EmployeeInfo,
} from '../types';
import {
  Warehouse,
  MapPin,
  Truck,
  Package,
  Store,
  CheckCircle2,
  Clock,
  XCircle,
  CalendarClock,
  ArrowRight,
  ArrowDown,
  Phone,
  Mail,
  FileCheck2,
  Hand,
} from 'lucide-react';

/**
 * Formats an ISO timestamp into a readable Date & Time string.
 */
export function formatTicketDateTime(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Resolves optional Origin Facilitating Store and Final Destination Facilitating Store,
 * with backward compatibility for legacy single-store tickets.
 */
export function getFacilitatingStores(ticket: MovementTicket): {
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
 * Returns whether this ticket uses any Facilitating Store (Origin or Destination).
 */
export function ticketHasFacilitatingStore(ticket: MovementTicket): boolean {
  const { originFac, destFac } = getFacilitatingStores(ticket);
  return Boolean(originFac || destFac);
}

/**
 * Exact ordered workflow steps depending on whether Facilitating Store is enabled
 * at Origin and/or Final Destination.
 */
export function getWorkflowSteps(
  hasOriginFac: boolean,
  hasDestFac = false
): {
  id: WorkflowStage;
  label: string;
  shortLabel: string;
}[] {
  const steps: { id: WorkflowStage; label: string; shortLabel: string }[] = [
    { id: 'ticket_raised', label: 'Ticket Raised', shortLabel: 'Raised' },
  ];

  if (hasOriginFac) {
    steps.push({
      id: 'handed_over_to_origin_facilitating',
      label: 'Origin Handed Over to Facilitating Store',
      shortLabel: 'Origin → Fac.',
    });
  }

  steps.push({ id: 'driver_assigned', label: 'Driver Assigned', shortLabel: 'Driver Assigned' });

  if (hasOriginFac) {
    steps.push({
      id: 'handed_over_by_facilitating_to_driver',
      label: 'Handed Over by Facilitating Store to Driver',
      shortLabel: 'Fac. → Driver',
    });
  }

  steps.push({ id: 'collected_by_driver', label: 'Collected by Driver', shortLabel: 'Collected' });

  if (hasDestFac) {
    steps.push({
      id: 'dropoff_facilitating',
      label: 'Facilitating Store Drop-off',
      shortLabel: 'Dest. Fac. Drop',
    });
  }

  steps.push(
    { id: 'pod_pending', label: 'Drop-off for POD', shortLabel: 'POD' },
    { id: 'closed', label: 'POD Complete (Ticket Closed)', shortLabel: 'Closed' }
  );

  return steps;
}

/**
 * Computes the effective WorkflowStage for backward compatibility with older tickets.
 */
export function getEffectiveWorkflowStage(ticket: MovementTicket): WorkflowStage {
  const raw = ticket.workflowStage as string | undefined;
  if (raw === 'handed_over_to_facilitating') {
    return 'handed_over_by_facilitating_to_driver';
  }
  if (raw) return raw as WorkflowStage;
  if (ticket.status === 'completed') return 'closed';
  if (ticket.status === 'in_progress') return 'collected_by_driver';
  if (ticket.status === 'approved' || ticket.assignedDriver) return 'driver_assigned';
  return 'ticket_raised';
}

/**
 * Resolves Email ID (Column G) and Mobile Number (Column H) for any store name
 * from the synced Store Contacts list.
 */
export function resolveStoreContact(
  storeName?: string,
  stores?: StoreItem[]
): { mobile: string; email: string } {
  if (!storeName || !stores || stores.length === 0) {
    return { mobile: '', email: '' };
  }
  const clean = storeName.trim().toLowerCase();
  const match = stores.find((s) => s.name.trim().toLowerCase() === clean);
  return {
    mobile: match?.mobile?.trim() || '',
    email: match?.email?.trim() || '',
  };
}

/**
 * Finds an employee matching a store/location name from the synced Users list.
 */
export function resolveStoreEmployee(
  storeName?: string,
  users?: PortalUser[]
): EmployeeInfo | undefined {
  if (!storeName || !users || users.length === 0) return undefined;
  const clean = storeName.trim().toLowerCase();
  const match = users.find(
    (u) =>
      (u.location && u.location.trim().toLowerCase() === clean) ||
      (u.store && u.store.trim().toLowerCase() === clean)
  );
  if (!match) return undefined;
  return {
    employeeId: match.employeeId,
    fullName: match.fullName,
    designation: match.designation || 'Staff',
    mobile: match.mobile || '',
  };
}

interface RouteMovementInfographicProps {
  ticket: MovementTicket;
  stores?: StoreItem[];
  users?: PortalUser[];
  compact?: boolean;
  showContacts?: boolean;
  fallbackOriginMobile?: string;
  fallbackOriginEmail?: string;
  onEditPerson?: (target: 'origin_person' | 'dest_person') => void;
}

/**
 * Single unified connected route flow (zero duplication):
 * Origin -> [Facilitating Store (Origin)] -> [Facilitating Store (Destination)] -> Final Destination
 */
export const RouteMovementInfographic: React.FC<RouteMovementInfographicProps> = ({
  ticket,
  stores,
  users,
  compact = false,
  showContacts = true,
  fallbackOriginMobile,
  fallbackOriginEmail,
  onEditPerson,
}) => {
  const { originFac, destFac } = getFacilitatingStores(ticket);

  const originLive = resolveStoreContact(ticket.origin, stores);
  const originFacLive = originFac ? resolveStoreContact(originFac, stores) : { mobile: '', email: '' };
  const destFacLive = destFac ? resolveStoreContact(destFac, stores) : { mobile: '', email: '' };
  const destLive = resolveStoreContact(ticket.destination, stores);

  // Resolve Origin & Final Destination employee details (saved on ticket -> live Users match -> creator fallback for Origin)
  const creatorFallback: EmployeeInfo | undefined = ticket.createdBy
    ? {
        employeeId: ticket.createdByEmployeeId || '—',
        fullName: ticket.createdBy,
        designation: ticket.createdByDesignation || 'Creator',
        mobile: ticket.createdByMobile || '',
      }
    : undefined;

  const originPerson =
    ticket.originEmployee || resolveStoreEmployee(ticket.origin, users) || creatorFallback;
  const destPerson = ticket.destinationEmployee || resolveStoreEmployee(ticket.destination, users);

  const nodes: {
    key: string;
    label: string;
    name: string;
    mobile: string;
    email: string;
    handover?: HandoverDetails;
    personTitle?: string;
    person?: EmployeeInfo;
    editTarget?: 'origin_person' | 'dest_person';
    cardClass: string;
    iconBgClass: string;
    labelClass: string;
    dividerClass: string;
    phoneClass: string;
    Icon: React.FC<{ className?: string }>;
  }[] = [
    {
      key: 'origin',
      label: 'Origin',
      name: ticket.origin,
      mobile:
        originLive.mobile || ticket.originContactMobile || ticket.contactMobile || fallbackOriginMobile || '',
      email:
        originLive.email || ticket.originContactEmail || ticket.contactEmail || fallbackOriginEmail || '',
      personTitle: 'Origin Contact',
      person: originPerson,
      editTarget: 'origin_person',
      cardClass: 'bg-gradient-to-br from-blue-50 to-white border-blue-200',
      iconBgClass: 'bg-blue-600 text-white',
      labelClass: 'text-blue-700',
      dividerClass: 'border-blue-100',
      phoneClass: 'text-blue-600',
      Icon: Warehouse,
    },
  ];

  if (originFac) {
    nodes.push({
      key: 'origin_fac',
      label: 'Facilitating (Origin)',
      name: originFac,
      mobile: originFacLive.mobile || ticket.originFacilitatingContactMobile || ticket.storeContactMobile || '',
      email: originFacLive.email || ticket.originFacilitatingContactEmail || ticket.storeContactEmail || '',
      handover: ticket.originHandover,
      cardClass: 'bg-gradient-to-br from-amber-50 to-white border-amber-200',
      iconBgClass: 'bg-amber-500 text-white',
      labelClass: 'text-amber-700',
      dividerClass: 'border-amber-100',
      phoneClass: 'text-amber-600',
      Icon: Store,
    });
  }

  if (destFac) {
    nodes.push({
      key: 'dest_fac',
      label: 'Facilitating (Dest.)',
      name: destFac,
      mobile: destFacLive.mobile || ticket.destFacilitatingContactMobile || '',
      email: destFacLive.email || ticket.destFacilitatingContactEmail || '',
      handover: ticket.destHandover,
      cardClass: 'bg-gradient-to-br from-orange-50 to-white border-orange-200',
      iconBgClass: 'bg-orange-500 text-white',
      labelClass: 'text-orange-700',
      dividerClass: 'border-orange-100',
      phoneClass: 'text-orange-600',
      Icon: Store,
    });
  }

  nodes.push({
    key: 'destination',
    label: 'Final Destination',
    name: ticket.destination,
    mobile: destLive.mobile || ticket.destinationContactMobile || '',
    email: destLive.email || ticket.destinationContactEmail || '',
    personTitle: 'Destination Contact',
    person: destPerson,
    editTarget: 'dest_person',
    cardClass: 'bg-gradient-to-br from-emerald-50 to-white border-emerald-200',
    iconBgClass: 'bg-emerald-600 text-white',
    labelClass: 'text-emerald-700',
    dividerClass: 'border-emerald-100',
    phoneClass: 'text-emerald-600',
    Icon: MapPin,
  });

  const gridTemplateClass =
    nodes.length === 4
      ? 'lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]'
      : nodes.length === 3
        ? 'lg:grid-cols-[1fr_auto_1fr_auto_1fr]'
        : 'lg:grid-cols-[1fr_auto_1fr]';

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className={`grid grid-cols-1 items-stretch gap-2 ${gridTemplateClass}`}>
        {nodes.map((node, idx) => {
          const Icon = node.Icon;
          return (
            <React.Fragment key={node.key}>
              <div className={`flex flex-col justify-start border rounded-xl p-3 min-w-0 ${node.cardClass}`}>
                <div className="flex items-start gap-2.5">
                  <div className={`p-2 rounded-lg shrink-0 shadow-sm ${node.iconBgClass}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`text-[9px] font-extrabold uppercase tracking-wider ${node.labelClass}`}>
                      {node.label}
                    </p>
                    <p className="text-xs font-bold text-slate-900 break-words leading-snug mt-0.5">
                      {node.name}
                    </p>
                  </div>
                </div>
                {showContacts && (
                  <div className={`mt-2.5 pt-2 border-t space-y-1 text-[11px] ${node.dividerClass}`}>
                    <p className="flex items-center gap-1.5 text-slate-700">
                      <Phone className={`w-3 h-3 shrink-0 ${node.phoneClass}`} />
                      {node.mobile ? (
                        <a href={`tel:${node.mobile}`} className="font-semibold hover:underline">
                          {node.mobile}
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </p>
                    <p className="flex items-start gap-1.5 text-slate-500 break-all text-[10px]">
                      <Mail className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                      <span>{node.email || '—'}</span>
                    </p>
                  </div>
                )}
                {node.handover && (
                  <div className="mt-2 pt-2 border-t border-emerald-200/80 text-[10px] space-y-0.5 text-emerald-900">
                    <p className="font-bold flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      Handed Over By
                    </p>
                    <p className="font-semibold break-words">
                      {node.handover.fullName} ({node.handover.employeeId})
                    </p>
                    <p className="text-slate-600 break-words">
                      {node.handover.designation}
                      {node.handover.mobile ? ` · ${node.handover.mobile}` : ''}
                    </p>
                  </div>
                )}
                {!node.handover && node.personTitle && (
                  <div className={`mt-2 pt-2 border-t text-[10px] space-y-0.5 text-slate-700 ${node.dividerClass}`}>
                    <div className="flex items-center justify-between gap-1">
                      <p className={`font-bold ${node.labelClass}`}>{node.personTitle}</p>
                      {onEditPerson && node.editTarget && (
                        <button
                          type="button"
                          onClick={() => onEditPerson(node.editTarget!)}
                          className="text-[9.5px] font-bold text-blue-700 hover:underline shrink-0"
                        >
                          {node.person ? 'Edit' : '+ Add'}
                        </button>
                      )}
                    </div>
                    {node.person ? (
                      <>
                        <p className="font-semibold text-slate-900 break-words">
                          {node.person.fullName}
                          {node.person.employeeId && node.person.employeeId !== '—'
                            ? ` (${node.person.employeeId})`
                            : ''}
                        </p>
                        <p className="text-slate-600 break-words">
                          {node.person.designation}
                          {node.person.mobile ? (
                            <>
                              {' · '}
                              <a href={`tel:${node.person.mobile}`} className="font-semibold hover:underline">
                                {node.person.mobile}
                              </a>
                            </>
                          ) : null}
                        </p>
                      </>
                    ) : (
                      <p className="text-slate-400 italic">No user linked yet</p>
                    )}
                  </div>
                )}
              </div>

              {idx < nodes.length - 1 && (
                <div className="flex lg:flex-col items-center justify-center gap-1 px-0.5 py-0.5">
                  {idx === 0 ? (
                    <div className="flex items-center justify-center gap-1 px-2 h-7 rounded-full bg-blue-50 border border-blue-200 text-blue-700 shadow-xs whitespace-nowrap text-[10px] font-extrabold">
                      <Truck className="w-3.5 h-3.5" />
                      {nodes.length === 2 && <span>{ticket.cartons} ctn</span>}
                    </div>
                  ) : (
                    <div className="flex items-center justify-center gap-0.5 px-2 h-7 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold shadow-xs whitespace-nowrap">
                      <Package className="w-3.5 h-3.5" />
                      {idx === nodes.length - 2 && <span>{ticket.cartons}</span>}
                    </div>
                  )}
                  <ArrowRight className="hidden lg:block w-3.5 h-3.5 text-blue-500" />
                  <ArrowDown className="lg:hidden w-3.5 h-3.5 text-blue-500" />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Clean single meta bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Truck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <strong className="text-slate-700">Driver:</strong>{' '}
          {ticket.assignedDriver || 'Pending Assignment'}
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Package className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <strong className="text-slate-700">Cartons:</strong> {ticket.cartons}
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <CalendarClock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <strong className="text-slate-700">Raised:</strong> {formatTicketDateTime(ticket.createdAt)}
        </span>
        {(ticket.createdByEmployeeId || ticket.createdByDesignation || ticket.createdByMobile) && (
          <span className="w-full pt-1.5 border-t border-slate-100 text-[10.5px] text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <strong className="text-slate-700">Created By:</strong>
            <span className="font-semibold text-slate-900">
              {ticket.createdBy}
              {ticket.createdByEmployeeId ? ` (${ticket.createdByEmployeeId})` : ''}
            </span>
            {ticket.createdByDesignation && <span>· {ticket.createdByDesignation}</span>}
            {ticket.createdByMobile && (
              <a href={`tel:${ticket.createdByMobile}`} className="font-semibold text-blue-700 hover:underline">
                · {ticket.createdByMobile}
              </a>
            )}
          </span>
        )}
      </div>
    </div>
  );
};

interface StatusProgressStepperProps {
  ticket: MovementTicket;
}

const STAGE_ICONS: Record<WorkflowStage, React.FC<{ className?: string }>> = {
  ticket_raised: Clock,
  handed_over_to_origin_facilitating: Store,
  driver_assigned: Truck,
  handed_over_by_facilitating_to_driver: Hand,
  collected_by_driver: Package,
  dropoff_facilitating: Store,
  pod_pending: FileCheck2,
  closed: CheckCircle2,
};

/**
 * Dynamic transport workflow progress stepper matching the user's exact flow
 * (with optional Facilitating Store at Origin and/or Final Destination).
 */
export const StatusProgressStepper: React.FC<StatusProgressStepperProps> = ({ ticket }) => {
  if (ticket.status === 'rejected') {
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-rose-50 border border-rose-200 text-rose-700 rounded-full text-[11px] font-bold">
        <XCircle className="w-3.5 h-3.5" />
        <span>Movement Rejected</span>
      </div>
    );
  }

  const { originFac, destFac } = getFacilitatingStores(ticket);
  const steps = getWorkflowSteps(Boolean(originFac), Boolean(destFac));
  const currentStage = getEffectiveWorkflowStage(ticket);
  const currentIndex = Math.max(
    0,
    steps.findIndex((s) => s.id === currentStage)
  );

  return (
    <div className="flex items-center gap-1 overflow-x-auto py-0.5">
      {steps.map((step, idx) => {
        const Icon = STAGE_ICONS[step.id];
        const done = idx <= currentIndex;
        const active = idx === currentIndex;
        const isClosed = step.id === 'closed' && done;
        return (
          <React.Fragment key={step.id}>
            <div
              title={step.label}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap border ${
                isClosed
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : active
                    ? 'bg-[#1e40af] text-white border-[#1e40af]'
                    : done
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-50 text-slate-400 border-slate-200'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{step.shortLabel}</span>
            </div>
            {idx < steps.length - 1 && (
              <span
                className={`w-2.5 h-0.5 shrink-0 ${
                  idx < currentIndex ? 'bg-emerald-400' : 'bg-slate-200'
                }`}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
export interface PendingActionInfo {
  isClosed: boolean;
  isRejected: boolean;
  nextStage: WorkflowStage | null;
  pendingStepLabel: string;
  pendingWithRole: string;
  pendingWithName: string;
  pendingWithMobile?: string;
  category: 'origin' | 'admin' | 'facilitating' | 'driver' | 'destination' | 'closed' | 'rejected';
}

/**
 * Determines which workflow step is currently pending on a ticket and who is responsible for it.
 */
export function getTicketPendingInfo(
  ticket: MovementTicket,
  stores?: StoreItem[],
  users?: PortalUser[]
): PendingActionInfo {
  if (ticket.status === 'cancelled') {
    return {
      isClosed: false,
      isRejected: true,
      nextStage: null,
      pendingStepLabel: 'Shipment Cancelled',
      pendingWithRole: 'Cancelled',
      pendingWithName: ticket.cancelledBy || '—',
      category: 'rejected',
    };
  }

  if (ticket.status === 'rejected') {
    return {
      isClosed: false,
      isRejected: true,
      nextStage: null,
      pendingStepLabel: 'Movement Rejected',
      pendingWithRole: 'Rejected',
      pendingWithName: '—',
      category: 'rejected',
    };
  }

  const { originFac, destFac } = getFacilitatingStores(ticket);
  const steps = getWorkflowSteps(Boolean(originFac), Boolean(destFac));
  const currentStage = getEffectiveWorkflowStage(ticket);
  const currentIdx = Math.max(
    0,
    steps.findIndex((s) => s.id === currentStage)
  );
  const nextStep = currentIdx < steps.length - 1 ? steps[currentIdx + 1] : null;

  if (!nextStep || currentStage === 'closed' || ticket.status === 'completed') {
    return {
      isClosed: true,
      isRejected: false,
      nextStage: null,
      pendingStepLabel: 'All steps completed',
      pendingWithRole: 'Closed',
      pendingWithName: ticket.closedAt ? formatTicketDateTime(ticket.closedAt) : 'Completed',
      category: 'closed',
    };
  }

  const findDriverMobile = (driverName?: string) => {
    if (!driverName || !users) return undefined;
    const clean = driverName.trim().toLowerCase();
    return users.find((u) => u.fullName.trim().toLowerCase() === clean)?.mobile?.trim() || undefined;
  };

  const originContact = resolveStoreContact(ticket.origin, stores);
  const originEmp = ticket.originEmployee || resolveStoreEmployee(ticket.origin, users);
  const originFacContact = originFac ? resolveStoreContact(originFac, stores) : { mobile: '', email: '' };
  const destContact = resolveStoreContact(ticket.destination, stores);
  const destEmp = ticket.destinationEmployee || resolveStoreEmployee(ticket.destination, users);
  const tc = ticket.taskConfirmations || {};

  // Dual-confirmation pickup status once a driver is assigned and goods not yet fully collected
  const pickupStoreDone = Boolean(tc.pickupStoreConfirmed?.confirmed);
  const pickupDriverDone = Boolean(tc.pickupDriverConfirmed?.confirmed);
  const driverDelivDone = Boolean(tc.driverDelivered?.confirmed);
  const destFacRecDone = Boolean(tc.destFacReceived?.confirmed || ticket.destHandover);
  const destFacDelivDone = Boolean(tc.destFacDeliveredToFinal?.confirmed);
  const destFinalDone = Boolean(tc.destFinalReceived?.confirmed);

  if (
    ticket.assignedDriver &&
    (currentStage === 'driver_assigned' ||
      currentStage === 'handed_over_by_facilitating_to_driver' ||
      currentStage === 'ticket_raised' ||
      currentStage === 'handed_over_to_origin_facilitating')
  ) {
    const storeOwnerLabel = originFac || ticket.origin;
    const storeOwnerRole = originFac ? 'Facilitating Store (Origin)' : 'Origin Store';
    if (!pickupStoreDone && !pickupDriverDone) {
      return {
        isClosed: false,
        isRejected: false,
        nextStage: 'collected_by_driver',
        pendingStepLabel: 'Physical Goods Collection',
        pendingWithRole: `${storeOwnerRole} & Driver`,
        pendingWithName: `${storeOwnerLabel} / ${ticket.assignedDriver}`,
        pendingWithMobile: findDriverMobile(ticket.assignedDriver),
        category: originFac ? 'facilitating' : 'driver',
      };
    }
  }

  // After pickup (in transit): show exact remaining delivery / fac. store confirmations
  if (
    currentStage === 'collected_by_driver' ||
    currentStage === 'dropoff_facilitating' ||
    currentStage === 'pod_pending'
  ) {
    if (destFac) {
      if (!driverDelivDone || !destFacRecDone) {
        const bothPending = !driverDelivDone && !destFacRecDone;
        const label = bothPending
          ? `Delivery to ${destFac}`
          : !driverDelivDone
            ? `Confirm Delivery to ${destFac}`
            : `Confirm Receipt at ${destFac}`;
        return {
          isClosed: false,
          isRejected: false,
          nextStage: 'dropoff_facilitating',
          pendingStepLabel: label,
          pendingWithRole: bothPending
            ? 'Driver & Fac. Store (Dest.)'
            : !driverDelivDone
              ? 'Driver'
              : 'Facilitating Store (Dest.)',
          pendingWithName: bothPending
            ? `${ticket.assignedDriver || 'Driver'} / ${destFac}`
            : !driverDelivDone
              ? ticket.assignedDriver || 'Driver'
              : destFac,
          pendingWithMobile: !driverDelivDone ? findDriverMobile(ticket.assignedDriver) : undefined,
          category: !driverDelivDone ? 'driver' : 'facilitating',
        };
      }
      if (!destFacDelivDone || !destFinalDone) {
        const bothPending = !destFacDelivDone && !destFinalDone;
        const label = bothPending
          ? `Final Delivery to ${ticket.destination}`
          : !destFacDelivDone
            ? `Deliver to Final Location (${ticket.destination})`
            : 'Confirm Goods Receipt (Final POD)';
        return {
          isClosed: false,
          isRejected: false,
          nextStage: 'closed',
          pendingStepLabel: label,
          pendingWithRole: bothPending
            ? 'Fac. Store (Dest.) & Final Dest.'
            : !destFacDelivDone
              ? 'Facilitating Store (Dest.)'
              : 'Final Destination',
          pendingWithName: bothPending
            ? `${destFac} / ${ticket.destination}`
            : !destFacDelivDone
              ? destFac
              : ticket.destination,
          pendingWithMobile: !destFacDelivDone
            ? undefined
            : destEmp?.mobile || destContact.mobile || ticket.destinationContactMobile || undefined,
          category: !destFacDelivDone ? 'facilitating' : 'destination',
        };
      }
    } else if (!driverDelivDone || !destFinalDone) {
      const bothPending = !driverDelivDone && !destFinalDone;
      const label = bothPending
        ? 'Delivery Confirmation'
        : !driverDelivDone
          ? `Confirm Goods Delivery (${ticket.destination})`
          : 'Confirm Goods Receipt (POD)';
      return {
        isClosed: false,
        isRejected: false,
        nextStage: 'closed',
        pendingStepLabel: label,
        pendingWithRole: bothPending
          ? 'Driver & Final Destination'
          : !driverDelivDone
            ? 'Driver'
            : 'Final Destination',
        pendingWithName: bothPending
          ? `${ticket.assignedDriver || 'Driver'} / ${ticket.destination}`
          : !driverDelivDone
            ? ticket.assignedDriver || 'Driver'
            : destEmp?.fullName
              ? `${destEmp.fullName} (${ticket.destination})`
              : ticket.destination,
        pendingWithMobile: !driverDelivDone
          ? findDriverMobile(ticket.assignedDriver)
          : destEmp?.mobile || destContact.mobile || ticket.destinationContactMobile || undefined,
        category: !driverDelivDone ? 'driver' : 'destination',
      };
    }
  }

  switch (nextStep.id) {
    case 'handed_over_to_origin_facilitating':
      return {
        isClosed: false,
        isRejected: false,
        nextStage: nextStep.id,
        pendingStepLabel: `Handover to ${originFac || 'Origin Fac. Store'}`,
        pendingWithRole: 'Facilitating Store (Origin)',
        pendingWithName: originFac || ticket.origin,
        pendingWithMobile:
          originEmp?.mobile ||
          originContact.mobile ||
          ticket.originContactMobile ||
          ticket.contactMobile ||
          undefined,
        category: 'facilitating',
      };

    case 'driver_assigned':
      return {
        isClosed: false,
        isRejected: false,
        nextStage: nextStep.id,
        pendingStepLabel: 'Assign Driver',
        pendingWithRole: 'Admin',
        pendingWithName: 'Admin',
        category: 'admin',
      };

    case 'handed_over_by_facilitating_to_driver':
      return {
        isClosed: false,
        isRejected: false,
        nextStage: nextStep.id,
        pendingStepLabel: 'Physical Goods Collection',
        pendingWithRole: 'Facilitating Store (Origin)',
        pendingWithName: ticket.originHandover?.fullName
          ? `${ticket.originHandover.fullName} (${originFac})`
          : originFac || 'Origin Facilitating Store',
        pendingWithMobile:
          ticket.originHandover?.mobile ||
          originFacContact.mobile ||
          ticket.originFacilitatingContactMobile ||
          ticket.storeContactMobile ||
          undefined,
        category: 'facilitating',
      };

    case 'collected_by_driver':
      return {
        isClosed: false,
        isRejected: false,
        nextStage: nextStep.id,
        pendingStepLabel: 'Physical Goods Collection',
        pendingWithRole: 'Driver',
        pendingWithName: ticket.assignedDriver || 'Driver not assigned',
        pendingWithMobile: findDriverMobile(ticket.assignedDriver),
        category: 'driver',
      };

    case 'dropoff_facilitating':
      return {
        isClosed: false,
        isRejected: false,
        nextStage: nextStep.id,
        pendingStepLabel: `Drop-off at ${destFac || 'Dest. Fac. Store'}`,
        pendingWithRole: 'Driver',
        pendingWithName: ticket.assignedDriver || 'Driver not assigned',
        pendingWithMobile: findDriverMobile(ticket.assignedDriver),
        category: 'driver',
      };

    case 'pod_pending':
      return {
        isClosed: false,
        isRejected: false,
        nextStage: nextStep.id,
        pendingStepLabel: `Delivery for POD (${ticket.destination})`,
        pendingWithRole: 'Driver',
        pendingWithName: ticket.assignedDriver || 'Driver not assigned',
        pendingWithMobile: findDriverMobile(ticket.assignedDriver),
        category: 'driver',
      };

    case 'closed':
      return {
        isClosed: false,
        isRejected: false,
        nextStage: nextStep.id,
        pendingStepLabel: 'Confirm Goods Receipt (POD)',
        pendingWithRole: 'Final Destination',
        pendingWithName: destEmp?.fullName
          ? `${destEmp.fullName} (${ticket.destination})`
          : ticket.destination,
        pendingWithMobile:
          destEmp?.mobile || destContact.mobile || ticket.destinationContactMobile || undefined,
        category: 'destination',
      };

    default:
      return {
        isClosed: false,
        isRejected: false,
        nextStage: nextStep.id,
        pendingStepLabel: nextStep.label,
        pendingWithRole: 'Admin',
        pendingWithName: 'Admin',
        category: 'admin',
      };
  }
}

interface PendingActionBadgeProps {
  ticket: MovementTicket;
  stores?: StoreItem[];
  users?: PortalUser[];
  compact?: boolean;
}

const CATEGORY_STYLES: Record<PendingActionInfo['category'], string> = {
  origin: 'bg-blue-50 border-blue-200 text-blue-900',
  admin: 'bg-indigo-50 border-indigo-200 text-indigo-900',
  facilitating: 'bg-amber-50 border-amber-200 text-amber-900',
  driver: 'bg-sky-50 border-sky-200 text-sky-900',
  destination: 'bg-orange-50 border-orange-200 text-orange-900',
  closed: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  rejected: 'bg-rose-50 border-rose-200 text-rose-800',
};

/**
 * Compact banner clearly showing which workflow step is pending and from whom.
 */
export const PendingActionBadge: React.FC<PendingActionBadgeProps> = ({
  ticket,
  stores,
  users,
  compact = false,
}) => {
  const info = getTicketPendingInfo(ticket, stores, users);
  const styleClass = CATEGORY_STYLES[info.category];

  if (info.isClosed) {
    return (
      <div
        className={`inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl border px-3 ${
          compact ? 'py-1 text-[11px]' : 'py-1.5 text-xs'
        } font-semibold ${styleClass}`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
        <span>Closed — No step pending</span>
        {ticket.closedAt && (
          <span className="font-normal text-emerald-700">· {info.pendingWithName}</span>
        )}
      </div>
    );
  }

  if (info.isRejected) {
    return (
      <div
        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 ${
          compact ? 'py-1 text-[11px]' : 'py-1.5 text-xs'
        } font-semibold ${styleClass}`}
      >
        <XCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
        <span>{info.pendingStepLabel}</span>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 ${
        compact ? 'py-1.5 text-[11px]' : 'py-2 text-xs'
      } ${styleClass}`}
    >
      <span className="inline-flex items-center gap-1.5 font-bold min-w-0">
        <Clock className="w-3.5 h-3.5 shrink-0 opacity-80" />
        <span className="uppercase tracking-wider text-[9.5px] opacity-75">Pending Step:</span>
        <span className="break-words">{info.pendingStepLabel}</span>
      </span>
      <span className="hidden sm:inline opacity-40">|</span>
      <span className="inline-flex flex-wrap items-center gap-1 min-w-0">
        <span className="uppercase tracking-wider text-[9.5px] font-bold opacity-75">
          Pending From:
        </span>
        <span className="font-extrabold">{info.pendingWithRole}</span>
        {info.pendingWithName &&
          info.pendingWithName.trim().toLowerCase() !==
            info.pendingWithRole.trim().toLowerCase() && (
            <>
              <span className="opacity-70">—</span>
              <span className="font-semibold break-words">{info.pendingWithName}</span>
            </>
          )}
        {info.pendingWithMobile && (
          <a
            href={`tel:${info.pendingWithMobile}`}
            className="inline-flex items-center gap-0.5 font-bold underline hover:opacity-80 ml-1"
          >
            <Phone className="w-3 h-3 shrink-0" />
            {info.pendingWithMobile}
          </a>
        )}
      </span>
    </div>
  );
};
