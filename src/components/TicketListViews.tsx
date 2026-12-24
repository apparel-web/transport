import React, { useState, useEffect } from 'react';
import {
  MovementTicket,
  PortalUser,
  StoreItem,
  TicketTaskKey,
  UserSession,
} from '../types';
import {
  Truck,
  Package,
  Clock,
  CheckCircle2,
  XCircle,
  QrCode,
  CalendarClock,
  ExternalLink,
  LayoutPanelTop,
  List,
  LayoutGrid,
  GripHorizontal,
  User,
  Eye,
  History,
  Check,
} from 'lucide-react';
import {
  RouteMovementInfographic,
  StatusProgressStepper,
  PendingActionBadge,
  getTicketPendingInfo,
  PendingActionInfo,
  formatTicketDateTime,
} from './MovementInfographic';
import { getTicketWorkflowTasks, WorkflowTaskView } from '../services/workflowTasks';

export type TicketViewMode = 'details' | 'list' | 'content' | 'extra_small';

const VIEW_MODES: {
  id: TicketViewMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'details', label: 'Details', icon: LayoutPanelTop },
  { id: 'list', label: 'List', icon: List },
  { id: 'content', label: 'Content', icon: LayoutGrid },
  { id: 'extra_small', label: 'Extra Small', icon: GripHorizontal },
];

const STATUS_BADGE_CLASSES: Record<PendingActionInfo['category'], string> = {
  origin: 'bg-blue-50 border-blue-200 text-blue-800',
  admin: 'bg-indigo-50 border-indigo-200 text-indigo-800',
  facilitating: 'bg-amber-50 border-amber-200 text-amber-800',
  driver: 'bg-sky-50 border-sky-200 text-sky-800',
  destination: 'bg-orange-50 border-orange-200 text-orange-800',
  closed: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  rejected: 'bg-rose-50 border-rose-200 text-rose-700',
};

const STATUS_DOT_CLASSES: Record<PendingActionInfo['category'], string> = {
  origin: 'bg-blue-500',
  admin: 'bg-indigo-500',
  facilitating: 'bg-amber-500',
  driver: 'bg-sky-500',
  destination: 'bg-orange-500',
  closed: 'bg-emerald-500',
  rejected: 'bg-rose-500',
};

const QUICK_TASK_META: Record<
  TicketTaskKey,
  { label: string; buttonClass: string }
> = {
  originFacReceived: {
    label: 'Received',
    buttonClass: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
  pickupStoreConfirmed: {
    label: 'Collected',
    buttonClass: 'bg-[#1e40af] hover:bg-blue-800 text-white',
  },
  pickupDriverConfirmed: {
    label: 'Received',
    buttonClass: 'bg-sky-600 hover:bg-sky-700 text-white',
  },
  driverDelivered: {
    label: 'Delivered',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  destFacReceived: {
    label: 'Received',
    buttonClass: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
  destFacDeliveredToFinal: {
    label: 'Delivered',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  destFinalReceived: {
    label: 'Received',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
};

function getPrimaryActionTask(
  ticket: MovementTicket,
  session?: UserSession,
  stores?: StoreItem[]
): { taskKey: TicketTaskKey; task: WorkflowTaskView; label: string; buttonClass: string } | null {
  if (!session) return null;
  const tasks = getTicketWorkflowTasks(ticket, session, stores);
  const nextTask = tasks.find((task) => task.canAct && task.key !== 'assign_driver');
  if (!nextTask || nextTask.key === 'assign_driver') return null;
  const meta = QUICK_TASK_META[nextTask.key];
  return {
    taskKey: nextTask.key,
    task: nextTask,
    label: meta.label,
    buttonClass: meta.buttonClass,
  };
}

/**
 * Persists selected ticket view mode per screen with 'list' as the default.
 */
export function useTicketViewMode(
  storageKey: string,
  defaultMode: TicketViewMode = 'list'
): [TicketViewMode, React.Dispatch<React.SetStateAction<TicketViewMode>>] {
  const [viewMode, setViewMode] = useState<TicketViewMode>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (
        saved === 'details' ||
        saved === 'list' ||
        saved === 'content' ||
        saved === 'extra_small'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return defaultMode;
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, viewMode);
    } catch {
      // ignore storage errors
    }
  }, [storageKey, viewMode]);

  return [viewMode, setViewMode];
}

interface TicketViewModeSwitcherProps {
  value: TicketViewMode;
  onChange: (mode: TicketViewMode) => void;
}

export const TicketViewModeSwitcher: React.FC<TicketViewModeSwitcherProps> = ({
  value,
  onChange,
}) => {
  return (
    <div
      className="inline-flex flex-wrap items-center gap-1 bg-slate-100 border border-slate-200 rounded-xl p-1"
      role="group"
      aria-label="Ticket view mode"
    >
      {VIEW_MODES.map((mode) => {
        const Icon = mode.icon;
        const active = value === mode.id;
        return (
          <button
            key={mode.id}
            type="button"
            onClick={() => onChange(mode.id)}
            aria-pressed={active}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              active
                ? 'bg-[#1e40af] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{mode.label}</span>
          </button>
        );
      })}
    </div>
  );
};

interface TicketCollectionViewProps {
  tickets: MovementTicket[];
  viewMode: TicketViewMode;
  stores?: StoreItem[];
  users?: PortalUser[];
  session?: UserSession;
  drivers?: PortalUser[];
  onSelectTicket: (ticket: MovementTicket) => void;
  onAssignDriver?: (ticketId: string, driverName: string) => void;
  onConfirmTask?: (ticketId: string, taskKey: TicketTaskKey, note: string) => void;
  onOpenLogs?: (ticket: MovementTicket) => void;
  showActionButton?: boolean;
  actionLabel?: string;
}

export const TicketCollectionView: React.FC<TicketCollectionViewProps> = ({
  tickets,
  viewMode,
  stores,
  users,
  session,
  drivers,
  onSelectTicket,
  onAssignDriver,
  onConfirmTask,
  onOpenLogs,
  showActionButton = false,
  actionLabel = 'Details',
}) => {
  const isAdminWithAssign = Boolean(
    session?.role === 'admin' && onAssignDriver && drivers && drivers.length > 0
  );
  const showQuickActionColumn = Boolean(onConfirmTask && session);

  const renderDriverAssignSelect = (tk: MovementTicket, compact = true) => {
    if (!isAdminWithAssign || !drivers || !onAssignDriver) return null;
    const isLocked =
      tk.status === 'completed' ||
      tk.workflowStage === 'closed' ||
      tk.status === 'cancelled' ||
      tk.status === 'rejected';
    if (isLocked) return null;

    return (
      <select
        value={tk.assignedDriver || ''}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onChange={(e) => {
          e.stopPropagation();
          onAssignDriver(tk.id, e.target.value);
        }}
        aria-label={`Assign driver for ${tk.ticketNumber}`}
        title={tk.assignedDriver ? `Driver: ${tk.assignedDriver}` : 'Assign Driver'}
        className={`${
          compact
            ? 'max-w-[142px] px-2 py-1 text-[11px] rounded-lg'
            : 'px-2.5 py-1.5 text-xs rounded-xl'
        } border font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
          tk.assignedDriver
            ? 'bg-slate-50 border-slate-200 text-slate-800 hover:border-blue-300'
            : 'bg-blue-50 border-blue-300 text-[#1e40af] hover:bg-blue-100'
        }`}
      >
        <option value="">Assign Driver...</option>
        {drivers.map((d) => (
          <option key={d.employeeId} value={d.fullName}>
            {d.fullName}
          </option>
        ))}
      </select>
    );
  };

  if (viewMode === 'details') {
    return (
      <div className="space-y-4">
        {tickets.map((tk) => {
          const quickAction = onConfirmTask
            ? getPrimaryActionTask(tk, session, stores)
            : null;
          const driverDropdown = renderDriverAssignSelect(tk, false);

          return (
            <div
              key={tk.id}
              className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectTicket(tk)}
                    data-ticket-number={tk.ticketNumber}
                    className="inline-flex items-center gap-1.5 font-mono font-extrabold text-sm text-[#1e40af] hover:text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
                    title="Click to open · Right-click to copy ticket number"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>{tk.ticketNumber}</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </button>

                  <StatusProgressStepper ticket={tk} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                    <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                    {formatTicketDateTime(tk.createdAt)}
                  </span>
                  {driverDropdown}
                  {quickAction && onConfirmTask && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onConfirmTask(tk.id, quickAction.taskKey, '');
                      }}
                      title={quickAction.task.actionLabel}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${quickAction.buttonClass}`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{quickAction.label}</span>
                    </button>
                  )}
                  {onOpenLogs && (
                    <button
                      type="button"
                      onClick={() => onOpenLogs(tk)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white hover:bg-amber-50 border border-slate-300 hover:border-amber-300 text-slate-700 hover:text-amber-800 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0"
                      title="View step-by-step time logs & PDF"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Logs</span>
                    </button>
                  )}
                  {showActionButton && (
                    <button
                      type="button"
                      onClick={() => onSelectTicket(tk)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1e40af] hover:bg-blue-800 text-white rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{actionLabel}</span>
                    </button>
                  )}
                </div>
              </div>

              <PendingActionBadge ticket={tk} stores={stores} users={users} compact />

              <RouteMovementInfographic ticket={tk} stores={stores} users={users} compact />
            </div>
          );
        })}
      </div>
    );
  }

  if (viewMode === 'list') {
    return (
      <div className="overflow-x-auto border border-slate-200 rounded-2xl">
        <table className="w-full text-left border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
            <tr>
              <th className="px-3 py-2 whitespace-nowrap">Ticket No</th>
              <th className="px-3 py-2 whitespace-nowrap">Route</th>
              <th className="px-3 py-2 whitespace-nowrap text-center">Ctns</th>
              <th className="px-3 py-2 whitespace-nowrap">Driver</th>
              <th className="px-3 py-2 whitespace-nowrap">Pending From</th>
              <th className="px-3 py-2 whitespace-nowrap">Pending Task</th>
              <th className="px-3 py-2 whitespace-nowrap">Raised</th>
              {showQuickActionColumn && (
                <th className="px-3 py-2 text-right whitespace-nowrap">Action</th>
              )}
              {onOpenLogs && (
                <th className="px-3 py-2 text-right whitespace-nowrap">Logs</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[11.5px] bg-white">
            {tickets.map((tk) => {
              const pending = getTicketPendingInfo(tk, stores, users);
              const badgeClass = STATUS_BADGE_CLASSES[pending.category];
              const isCancelled = tk.status === 'cancelled';
              const routeText = `${tk.origin} → ${tk.destination}`;
              const pendingFromTitle =
                pending.pendingWithName &&
                pending.pendingWithName.trim().toLowerCase() !==
                  pending.pendingWithRole.trim().toLowerCase()
                  ? `${pending.pendingWithRole} — ${pending.pendingWithName}${
                      pending.pendingWithMobile ? ` (${pending.pendingWithMobile})` : ''
                    }`
                  : pending.pendingWithRole;
              const driverDropdown = renderDriverAssignSelect(tk, true);
              const quickAction = onConfirmTask
                ? getPrimaryActionTask(tk, session, stores)
                : null;

              return (
                <tr
                  key={tk.id}
                  onClick={() => onSelectTicket(tk)}
                  className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                >
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    <span
                      data-ticket-number={tk.ticketNumber}
                      title="Right-click to copy ticket number"
                      className="font-mono font-bold text-[#1e40af] inline-flex items-center gap-1"
                    >
                      {tk.ticketNumber}
                      <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />
                    </span>
                  </td>

                  <td className="px-3 py-2 whitespace-nowrap max-w-[260px]" title={routeText}>
                    <div className="truncate font-semibold text-slate-900">
                      {tk.origin}
                      <span className="mx-1 text-slate-400">→</span>
                      {tk.destination}
                    </div>
                  </td>

                  <td className="px-3 py-2 whitespace-nowrap text-center font-semibold text-slate-700 tabular-nums">
                    {tk.cartons}
                  </td>

                  <td
                    className="px-3 py-2 whitespace-nowrap max-w-[155px] text-slate-700"
                    title={tk.assignedDriver || 'Pending'}
                  >
                    {driverDropdown || (
                      <div className="truncate">{tk.assignedDriver || 'Pending'}</div>
                    )}
                  </td>

                  <td className="px-3 py-2 whitespace-nowrap" title={pendingFromTitle}>
                    {pending.isClosed ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${badgeClass}`}
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>Closed</span>
                      </span>
                    ) : pending.isRejected ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${badgeClass}`}
                      >
                        <XCircle className="w-3 h-3 shrink-0" />
                        <span>{isCancelled ? 'Cancelled' : 'Rejected'}</span>
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10.5px] font-bold max-w-[165px] ${badgeClass}`}
                      >
                        <span className="truncate">{pending.pendingWithRole}</span>
                      </span>
                    )}
                  </td>

                  <td className="px-3 py-2 whitespace-nowrap max-w-[190px]">
                    {pending.isClosed ? (
                      <span className="text-[11px] font-semibold text-emerald-700">
                        Completed
                      </span>
                    ) : pending.isRejected ? (
                      <span className="text-[11px] font-semibold text-rose-700">
                        {isCancelled ? 'Shipment Cancelled' : 'Rejected'}
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-800 max-w-full"
                        title={pending.pendingStepLabel}
                      >
                        <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                        <span className="truncate">{pending.pendingStepLabel}</span>
                      </span>
                    )}
                  </td>

                  <td className="px-3 py-2 whitespace-nowrap text-slate-500 text-[10.5px] tabular-nums">
                    {formatTicketDateTime(tk.createdAt)}
                  </td>

                  {showQuickActionColumn && (
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {quickAction && onConfirmTask ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onConfirmTask(tk.id, quickAction.taskKey, '');
                          }}
                          title={quickAction.task.actionLabel}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${quickAction.buttonClass}`}
                        >
                          <Check className="w-3 h-3 shrink-0" />
                          <span>{quickAction.label}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-300 select-none">—</span>
                      )}
                    </td>
                  )}

                  {onOpenLogs && (
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenLogs(tk);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-slate-700 hover:text-amber-800 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        title="View step-by-step time logs & PDF"
                      >
                        <History className="w-3 h-3" />
                        <span>Logs</span>
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (viewMode === 'content') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {tickets.map((tk) => {
          const pending = getTicketPendingInfo(tk, stores, users);
          const badgeClass = STATUS_BADGE_CLASSES[pending.category];
          const driverDropdown = renderDriverAssignSelect(tk, true);
          const quickAction = onConfirmTask
            ? getPrimaryActionTask(tk, session, stores)
            : null;

          return (
            <div
              key={tk.id}
              onClick={() => onSelectTicket(tk)}
              className="p-3.5 bg-slate-50 hover:bg-blue-50/40 border border-slate-200 hover:border-blue-300 rounded-xl cursor-pointer transition-all space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      data-ticket-number={tk.ticketNumber}
                      title="Right-click to copy ticket number"
                      className="font-mono font-extrabold text-sm text-[#1e40af]"
                    >
                      {tk.ticketNumber}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${badgeClass}`}
                    >
                      {pending.isClosed
                        ? 'Closed'
                        : pending.isRejected
                          ? tk.status === 'cancelled'
                            ? 'Cancelled'
                            : 'Rejected'
                          : pending.pendingWithRole}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-900 mt-1 break-words leading-snug">
                    {tk.origin} <span className="text-slate-400 mx-0.5">→</span> {tk.destination}
                  </p>
                </div>
                <span className="text-[10.5px] text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                  {formatTicketDateTime(tk.createdAt)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Package className="w-3 h-3 text-amber-600" />
                  <strong>{tk.cartons}</strong> ctns
                </span>
                <span className="inline-flex items-center gap-1">
                  <Truck className="w-3 h-3 text-slate-400" />
                  {tk.assignedDriver || 'Unassigned'}
                </span>
                <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                  <User className="w-3 h-3 text-slate-400" />
                  {tk.createdBy}
                </span>
              </div>

              {!pending.isClosed && !pending.isRejected && (
                <p className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-2.5 py-1 flex items-center gap-1.5 truncate">
                  <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                  <span className="truncate">{pending.pendingStepLabel}</span>
                </p>
              )}

              {(driverDropdown || quickAction || onOpenLogs) && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                  {driverDropdown}
                  {quickAction && onConfirmTask && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onConfirmTask(tk.id, quickAction.taskKey, '');
                      }}
                      title={quickAction.task.actionLabel}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${quickAction.buttonClass}`}
                    >
                      <Check className="w-3 h-3 shrink-0" />
                      <span>{quickAction.label}</span>
                    </button>
                  )}
                  {onOpenLogs && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenLogs(tk);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-slate-700 hover:text-amber-800 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      title="View step-by-step time logs & PDF"
                    >
                      <History className="w-3 h-3" />
                      <span>Logs</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-1.5">
      {tickets.map((tk) => {
        const pending = getTicketPendingInfo(tk, stores, users);
        const dotClass = STATUS_DOT_CLASSES[pending.category];

        return (
          <button
            key={tk.id}
            type="button"
            onClick={() => onSelectTicket(tk)}
            title={`${tk.ticketNumber} · ${tk.origin} → ${tk.destination} · ${pending.pendingStepLabel}`}
            className="w-full text-left px-2.5 py-1.5 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-lg transition-colors flex items-center gap-2 min-w-0 cursor-pointer"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
            <span
              data-ticket-number={tk.ticketNumber}
              title="Right-click to copy ticket number"
              className="font-mono font-bold text-[11px] text-[#1e40af] shrink-0"
            >
              {tk.ticketNumber}
            </span>
            <span className="text-[10.5px] text-slate-700 truncate flex-1 min-w-0">
              {tk.origin} → {tk.destination}
            </span>
            <span className="text-[10px] font-semibold text-slate-500 shrink-0 tabular-nums">
              {tk.cartons}c
            </span>
          </button>
        );
      })}
    </div>
  );
};
