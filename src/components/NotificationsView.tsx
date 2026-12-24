import React from 'react';
import { NotificationItem, UserSession, Language, MovementTicket, StoreItem } from '../types';
import { translations } from '../i18n/translations';
import { normalizeEmpNumber } from '../services/authService';
import {
  doesSessionMatchStore,
  isSessionAssignedDriver,
  isSessionOriginOwner,
  isSessionOriginFacOwner,
  isSessionDestFacOwner,
  isSessionDestinationOwner,
  isSessionInvolvedInTicket,
} from '../services/workflowTasks';
import {
  Bell,
  X,
  CheckCheck,
  CheckCircle2,
  Truck,
  PackagePlus,
  Hand,
  FileCheck2,
} from 'lucide-react';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  tickets?: MovementTicket[];
  stores?: StoreItem[];
  session: UserSession;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead?: () => void;
  onDismiss: (id: string) => void;
  onNavigateToTicket: (ticketNumber?: string) => void;
  lang: Language;
}

export function isNotificationForUser(
  n: NotificationItem,
  session: UserSession,
  tickets?: MovementTicket[],
  stores?: StoreItem[]
): boolean {
  const sessionEmpKey = normalizeEmpNumber(session.employeeId);
  const sessionName = (session.fullName || '').trim().toLowerCase();

  // Locate linked ticket when available
  let linkedTicket: MovementTicket | undefined;
  if (tickets && tickets.length > 0) {
    const tkNo = (
      n.ticketNumber ||
      n.title?.match(/MVT-\d+/i)?.[0] ||
      n.message?.match(/MVT-\d+/i)?.[0] ||
      ''
    )
      .trim()
      .toLowerCase();
    linkedTicket = tickets.find(
      (tk) =>
        (n.ticketId && tk.id === n.ticketId) ||
        (tkNo && tk.ticketNumber.trim().toLowerCase() === tkNo)
    );
  }

  // Strict targeted notifications (new workflow engine)
  if (n.recipientTarget) {
    if (n.recipientTarget === 'admin') {
      return session.role === 'admin';
    }
    if (n.recipientTarget === 'all_involved') {
      if (session.role === 'admin') return true;
      if (linkedTicket) return isSessionInvolvedInTicket(session, linkedTicket, stores);
    } else if (session.role === 'admin') {
      // Do NOT flood Admin with notifications meant specifically for Origin, Drivers, or Destination stores
      return false;
    }

    switch (n.recipientTarget) {
      case 'all_involved':
        if (linkedTicket) return isSessionInvolvedInTicket(session, linkedTicket, stores);
        return Boolean(
          (n.recipientEmployeeId && normalizeEmpNumber(n.recipientEmployeeId) === sessionEmpKey) ||
            (n.recipientDriverEmployeeId &&
              normalizeEmpNumber(n.recipientDriverEmployeeId) === sessionEmpKey) ||
            (n.recipientDriver && n.recipientDriver.trim().toLowerCase() === sessionName) ||
            doesSessionMatchStore(session, n.recipientLocation, stores) ||
            doesSessionMatchStore(session, n.recipientDestination, stores) ||
            doesSessionMatchStore(session, n.recipientOriginFacStore, stores) ||
            doesSessionMatchStore(session, n.recipientDestFacStore, stores) ||
            doesSessionMatchStore(session, n.recipientStore, stores)
        );
      case 'origin':
        if (linkedTicket) return isSessionOriginOwner(session, linkedTicket, stores);
        if (n.recipientEmployeeId && normalizeEmpNumber(n.recipientEmployeeId) === sessionEmpKey) {
          return true;
        }
        return doesSessionMatchStore(session, n.recipientLocation, stores);
      case 'origin_fac':
        if (linkedTicket) return isSessionOriginFacOwner(session, linkedTicket, stores);
        return doesSessionMatchStore(session, n.recipientOriginFacStore || n.recipientStore, stores);
      case 'driver':
        if (linkedTicket) return isSessionAssignedDriver(session, linkedTicket);
        if (
          n.recipientDriverEmployeeId &&
          normalizeEmpNumber(n.recipientDriverEmployeeId) === sessionEmpKey
        ) {
          return true;
        }
        if (n.recipientDriver && n.recipientDriver.trim().toLowerCase() === sessionName) {
          return true;
        }
        return false;
      case 'dest_fac':
        if (linkedTicket) return isSessionDestFacOwner(session, linkedTicket, stores);
        return doesSessionMatchStore(session, n.recipientDestFacStore || n.recipientStore, stores);
      case 'destination':
        if (linkedTicket) return isSessionDestinationOwner(session, linkedTicket, stores);
        return doesSessionMatchStore(session, n.recipientDestination, stores);
      default:
        break;
    }
  }

  // Legacy fallback for previously saved notifications without recipientTarget
  if (session.role === 'admin') return true;

  if (n.recipientEmployeeId && normalizeEmpNumber(n.recipientEmployeeId) === sessionEmpKey) {
    return true;
  }
  if (n.recipientUserName && n.recipientUserName.trim().toLowerCase() === sessionName) {
    return true;
  }
  if (
    n.recipientDriverEmployeeId &&
    normalizeEmpNumber(n.recipientDriverEmployeeId) === sessionEmpKey
  ) {
    return true;
  }

  if (linkedTicket && isSessionInvolvedInTicket(session, linkedTicket, stores)) {
    return true;
  }

  if (n.recipientRole && n.recipientRole === session.role) return true;
  if (
    doesSessionMatchStore(session, n.recipientLocation, stores) ||
    doesSessionMatchStore(session, n.recipientDestination, stores) ||
    doesSessionMatchStore(session, n.recipientOriginFacStore, stores) ||
    doesSessionMatchStore(session, n.recipientDestFacStore, stores) ||
    doesSessionMatchStore(session, n.recipientStore, stores)
  ) {
    return true;
  }
  if (n.recipientDriver && n.recipientDriver.trim().toLowerCase() === sessionName) return true;

  // General broadcasts with no targeted recipients
  if (
    !n.recipientTarget &&
    !n.recipientRole &&
    !n.recipientLocation &&
    !n.recipientDestination &&
    !n.recipientStore &&
    !n.recipientOriginFacStore &&
    !n.recipientDestFacStore &&
    !n.recipientDriver &&
    !n.recipientDriverEmployeeId &&
    !n.recipientEmployeeId &&
    !n.recipientUserName
  ) {
    return true;
  }
  return false;
}

export interface ShortNotificationDisplay {
  mainTitle: string;
  action: string;
  ticketNumber: string;
  kind: 'closed' | 'driver' | 'handover' | 'pod' | 'new' | 'stage';
}

/**
 * Normalizes both NEW and legacy/saved localStorage notifications into a crisp hierarchy:
 * - Line 1 (Large & Bold): Main point (e.g. "Driver Assigned - Qadeer Malik")
 * - Line 2: Short next action
 * - Line 3 (Small & muted): Ticket No · Timestamp
 */
export function formatShortNotification(n: NotificationItem): ShortNotificationDisplay {
  const rawTitle = (n.title || '').trim();
  const rawMsg = (n.message || '').trim();
  const combined = `${rawTitle} ${rawMsg}`.toLowerCase();

  const tkMatch = (
    n.ticketNumber ||
    rawTitle.match(/MVT-\d+/i)?.[0] ||
    rawMsg.match(/MVT-\d+/i)?.[0] ||
    ''
  )
    .trim()
    .toUpperCase();

  // Helper to strip leading "MVT-1234 · " if present
  const cleanTitleNoTicket = rawTitle.replace(/^MVT-\d+\s*[·:-]?\s*/i, '').trim();

  // Determine notification kind
  let kind: ShortNotificationDisplay['kind'] = 'stage';
  if (
    combined.includes('delivery completed') ||
    combined.includes('closed') ||
    combined.includes('pod completed')
  ) {
    kind = 'closed';
  } else if (
    combined.includes('goods in transit') ||
    combined.includes('driver') ||
    combined.includes('collected')
  ) {
    kind = 'driver';
  } else if (combined.includes('handover') || combined.includes('received at fac')) {
    kind = 'handover';
  } else if (
    combined.includes('pod') ||
    combined.includes('drop-off') ||
    combined.includes('goods delivered') ||
    combined.includes('delivered to final')
  ) {
    kind = 'pod';
  } else if (combined.includes('new ticket') || combined.includes('new request')) {
    kind = 'new';
  }

  // Shipment Cancelled
  if (combined.includes('shipment cancelled') || combined.includes('ticket cancelled')) {
    return {
      mainTitle: cleanTitleNoTicket || 'Shipment Cancelled',
      action: rawMsg || 'No action required — logged for tracking.',
      ticketNumber: tkMatch,
      kind: 'stage',
    };
  }

  // Ticket Re-Opened
  if (combined.includes('re-opened') || combined.includes('reopened')) {
    return {
      mainTitle: cleanTitleNoTicket || 'Ticket Re-Opened',
      action: rawMsg || 'Movement resumed by Origin Store.',
      ticketNumber: tkMatch,
      kind: 'new',
    };
  }

  // Delivery Completed / Closed
  if (
    combined.includes('delivery completed') ||
    combined.includes('ticket closed') ||
    combined.includes('pod completed') ||
    cleanTitleNoTicket.toLowerCase() === 'closed'
  ) {
    return {
      mainTitle: combined.includes('delivery completed')
        ? 'Delivery Completed'
        : 'Ticket Closed - POD Complete',
      action: rawMsg && !rawMsg.toLowerCase().includes('broadcasted')
        ? rawMsg
        : 'All movement confirmations completed.',
      ticketNumber: tkMatch,
      kind: 'closed',
    };
  }

  // Goods in Transit
  if (combined.includes('goods in transit')) {
    return {
      mainTitle: cleanTitleNoTicket || 'Goods in Transit',
      action: rawMsg.replace(/^Next:\s*/i, 'Action: ') || 'Shipment is on the way.',
      ticketNumber: tkMatch,
      kind: 'driver',
    };
  }

  if (combined.includes('driver assigned')) {
    const driverFromTitle =
      rawTitle.match(/Driver Assigned\s*[-:]\s*(.+)$/i)?.[1]?.trim() ||
      rawTitle.match(/Driver Assigned[^:]*:\s*(.+)$/i)?.[1]?.trim() ||
      '';
    const validTitleDriver =
      driverFromTitle && !driverFromTitle.toLowerCase().includes('driver assigned')
        ? driverFromTitle
        : '';
    const driver =
      validTitleDriver ||
      (n.recipientDriver && n.recipientDriver !== 'Unassigned' ? n.recipientDriver.trim() : '');
    const actionText = rawMsg
      ? rawMsg.replace(/^Next:\s*/i, 'Action: ')
      : driver
        ? `Action: ${driver} to collect`
        : 'Action: Proceed with collection';
    return {
      mainTitle: driver ? `Driver Assigned - ${driver}` : 'Driver Assigned',
      action: actionText,
      ticketNumber: tkMatch,
      kind: 'driver',
    };
  }

  if (
    combined.includes('given to driver') ||
    combined.includes('handed over by facilitating store to driver')
  ) {
    const driver =
      rawTitle.match(/Given to Driver\s*[-:]\s*(.+)$/i)?.[1]?.trim() ||
      (n.recipientDriver && n.recipientDriver !== 'Unassigned' ? n.recipientDriver.trim() : '');
    return {
      mainTitle: driver ? `Given to Driver - ${driver}` : 'Given to Driver',
      action: driver
        ? `Action: ${driver} to confirm collection`
        : 'Action: Driver to confirm collection',
      ticketNumber: tkMatch,
      kind: 'driver',
    };
  }

  if (combined.includes('collected by driver') || cleanTitleNoTicket.toLowerCase().startsWith('collected')) {
    const dest = n.recipientDestination ? ` → ${n.recipientDestination}` : '';
    return {
      mainTitle: `Collected by Driver${n.recipientDriver ? ` - ${n.recipientDriver}` : ''}`,
      action: rawMsg
        ? rawMsg.replace(/^Next:\s*/i, 'Action: ')
        : `Action: Deliver${dest || ' to destination'}`,
      ticketNumber: tkMatch,
      kind: 'driver',
    };
  }

  if (combined.includes('goods delivered') || combined.includes('delivered to final')) {
    return {
      mainTitle: cleanTitleNoTicket || 'Goods Delivered',
      action: rawMsg.replace(/^Next:\s*/i, 'Action: ') || 'Action: Confirm goods received',
      ticketNumber: tkMatch,
      kind: 'pod',
    };
  }

  if (combined.includes('ready for pod') || combined.includes('drop-off to pod')) {
    const dest = n.recipientDestination ? ` (${n.recipientDestination})` : '';
    return {
      mainTitle: `Ready for POD${n.recipientDestination ? ` - ${n.recipientDestination}` : ''}`,
      action: `Action: Confirm goods received${dest}`,
      ticketNumber: tkMatch,
      kind: 'pod',
    };
  }

  if (
    combined.includes('at dest. fac') ||
    combined.includes('facilitating store drop-off') ||
    combined.includes('received at dest. fac')
  ) {
    return {
      mainTitle: cleanTitleNoTicket || 'Arrived at Dest. Fac. Store',
      action: rawMsg
        ? rawMsg.replace(/^Next:\s*/i, 'Action: ')
        : n.recipientDestination
          ? `Action: Deliver to final location (${n.recipientDestination})`
          : 'Action: Deliver to final location',
      ticketNumber: tkMatch,
      kind: 'pod',
    };
  }

  if (
    combined.includes('handover done') ||
    combined.includes('handover recorded') ||
    combined.includes('handed over to origin') ||
    combined.includes('at fac. store') ||
    combined.includes('received at origin fac')
  ) {
    return {
      mainTitle: cleanTitleNoTicket || 'Handover Done',
      action: rawMsg
        ? rawMsg.replace(/^Next:\s*/i, 'Action: ')
        : 'Action: Admin to assign driver',
      ticketNumber: tkMatch,
      kind: 'handover',
    };
  }

  if (
    combined.includes('new ticket') ||
    combined.includes('new request') ||
    combined.includes('new movement request')
  ) {
    const route =
      n.recipientLocation && n.recipientDestination
        ? ` - ${n.recipientLocation} → ${n.recipientDestination}`
        : '';
    return {
      mainTitle: cleanTitleNoTicket.includes(' - ') ? cleanTitleNoTicket : `New Ticket${route}`,
      action: rawMsg
        ? rawMsg.replace(/^Next:\s*/i, 'Action: ')
        : n.recipientStore
          ? `Action: Handover to ${n.recipientStore}`
          : 'Action: Admin to assign driver',
      ticketNumber: tkMatch,
      kind: 'new',
    };
  }

  return {
    mainTitle: cleanTitleNoTicket || 'Ticket Update',
    action:
      rawMsg
        .replace(/^Next:\s*/i, 'Action: ')
        .replace(/Broadcasted to.*$/i, '')
        .replace(/Dispatched to:.*$/i, '')
        .trim() || 'Open ticket to view details.',
    ticketNumber: tkMatch,
    kind,
  };
}

export const NotificationKindIcon: React.FC<{
  kind: ShortNotificationDisplay['kind'];
  read: boolean;
}> = ({ kind, read }) => {
  const Icon =
    kind === 'closed'
      ? CheckCircle2
      : kind === 'driver'
        ? Truck
        : kind === 'handover'
          ? Hand
          : kind === 'pod'
            ? FileCheck2
            : kind === 'new'
              ? PackagePlus
              : Bell;

  const colorClass = read
    ? kind === 'closed'
      ? 'bg-emerald-50 text-emerald-600'
      : 'bg-slate-100 text-slate-500'
    : kind === 'closed'
      ? 'bg-emerald-600 text-white'
      : kind === 'pod'
        ? 'bg-orange-500 text-white'
        : kind === 'handover'
          ? 'bg-amber-500 text-white'
          : 'bg-blue-600 text-white';

  return (
    <div className={`mt-0.5 w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${colorClass}`}>
      <Icon className="w-3.5 h-3.5" />
    </div>
  );
};

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  tickets,
  stores,
  session,
  onMarkAsRead,
  onMarkAllAsRead,
  onDismiss,
  onNavigateToTicket,
  lang,
}) => {
  const t = translations[lang];
  const visible = notifications.filter((n) => isNotificationForUser(n, session, tickets, stores));
  const unreadCount = visible.filter((n) => !n.read).length;

  return (
    <div className="max-w-2xl mx-auto pb-10">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-blue-50 text-blue-700 rounded-lg">
              <Bell className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-slate-900">{t.notifications}</h2>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded-full text-[10px] font-bold">
                {unreadCount}
              </span>
            )}
          </div>
          {unreadCount > 0 && onMarkAllAsRead && (
            <button
              type="button"
              onClick={onMarkAllAsRead}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 px-2.5 py-1 rounded-lg transition-colors"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {visible.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">No notifications yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {visible.map((notif) => {
              const short = formatShortNotification(notif);
              return (
                <div
                  key={notif.id}
                  onClick={() => {
                    onMarkAsRead(notif.id);
                    const tkNo =
                      notif.ticketNumber ||
                      notif.title?.match(/MVT-\d+/i)?.[0] ||
                      notif.message?.match(/MVT-\d+/i)?.[0];
                    onNavigateToTicket(tkNo);
                  }}
                  className={`px-3.5 py-2.5 flex items-start gap-2.5 cursor-pointer transition-colors ${
                    notif.read ? 'bg-white hover:bg-slate-50' : 'bg-blue-50/50 hover:bg-blue-50'
                  }`}
                >
                  <NotificationKindIcon kind={short.kind} read={notif.read} />

                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-[13.5px] leading-snug break-words ${
                        notif.read ? 'font-bold text-slate-800' : 'font-extrabold text-slate-900'
                      }`}
                    >
                      {short.mainTitle}
                    </p>
                    <p
                      className={`text-[11px] leading-snug mt-0.5 break-words ${
                        short.kind === 'closed'
                          ? 'text-emerald-700 font-medium'
                          : 'text-slate-600 font-medium'
                      }`}
                    >
                      {short.action}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
                      {short.ticketNumber && (
                        <span className="font-mono font-semibold text-slate-500">
                          {short.ticketNumber}
                        </span>
                      )}
                      {short.ticketNumber && <span>·</span>}
                      <span>{notif.createdAt}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pt-1">
                    {!notif.read && <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDismiss(notif.id);
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-full transition-colors"
                      title="Dismiss"
                      aria-label="Dismiss notification"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
