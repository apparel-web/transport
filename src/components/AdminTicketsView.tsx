import React, { useState, useEffect } from 'react';
import {
  MovementTicket,
  Language,
  PortalUser,
  StoreItem,
  WorkflowStage,
  HandoverDetails,
  UserSession,
  TicketTaskKey,
} from '../types';
import { translations } from '../i18n/translations';
import {
  Trash2,
  Truck,
  QrCode,
  CalendarClock,
  CheckCircle2,
  XCircle,
  ArrowRight,
  ArrowLeft,
  UserCheck,
} from 'lucide-react';
import { TicketQrModal } from './TicketQrCode';
import { InlineHandoverForm } from './InlineHandoverForm';
import { TicketTasksPanel } from './TicketTasksPanel';
import {
  useTicketViewMode,
  TicketViewModeSwitcher,
  TicketCollectionView,
} from './TicketListViews';
import {
  RouteMovementInfographic,
  StatusProgressStepper,
  PendingActionBadge,
  getTicketPendingInfo,
  PendingActionInfo,
  formatTicketDateTime,
  getFacilitatingStores,
  getWorkflowSteps,
  getEffectiveWorkflowStage,
} from './MovementInfographic';

type HandoverTarget = 'origin' | 'dest' | 'origin_person' | 'dest_person';

interface AdminTicketsViewProps {
  tickets: MovementTicket[];
  drivers: PortalUser[];
  users: PortalUser[];
  stores: StoreItem[];
  session: UserSession;
  onConfirmTask?: (ticketId: string, taskKey: TicketTaskKey, note: string) => void;
  onCancelTicket?: (ticketId: string, reason: string) => void;
  onReopenTicket?: (ticketId: string) => void;
  onUpdateWorkflowStage: (id: string, stage: WorkflowStage) => void;
  onAssignDriver: (id: string, driverName: string) => void;
  onSaveHandover: (id: string, target: HandoverTarget, details: HandoverDetails) => void;
  onDeleteTicket: (id: string) => void;
  focusTicket?: { ticketNumber: string; nonce: number } | null;
  onClearFocusTicket?: () => void;
  lang: Language;
}

const emptyHandover = (): HandoverDetails => ({
  employeeId: '',
  fullName: '',
  designation: '',
  mobile: '',
  handedOverAt: new Date().toISOString(),
});

export const AdminTicketsView: React.FC<AdminTicketsViewProps> = ({
  tickets,
  drivers,
  users,
  stores,
  session,
  onConfirmTask,
  onCancelTicket,
  onReopenTicket,
  onUpdateWorkflowStage,
  onAssignDriver,
  onSaveHandover,
  onDeleteTicket,
  focusTicket,
  onClearFocusTicket,
  lang,
}) => {
  const t = translations[lang];
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [qrTicketId, setQrTicketId] = useState<string | null>(null);
  const [handoverCtx, setHandoverCtx] = useState<{
    ticketId: string;
    target: HandoverTarget;
  } | null>(null);
  const [draftHandover, setDraftHandover] = useState<HandoverDetails>(emptyHandover);
  const [pendingFilter, setPendingFilter] = useState<'all' | PendingActionInfo['category']>('all');
  const [viewMode, setViewMode] = useTicketViewMode('logistics_admin_tickets_view_mode', 'list');

  useEffect(() => {
    if (!focusTicket?.ticketNumber) return;
    const targetNo = focusTicket.ticketNumber.trim().toLowerCase();
    const match = tickets.find((tk) => tk.ticketNumber.trim().toLowerCase() === targetNo);
    if (match) {
      setSelectedTicketId(match.id);
      setHandoverCtx(null);
    }
    onClearFocusTicket?.();
  }, [focusTicket, tickets, onClearFocusTicket]);

  const selectedTicket = selectedTicketId
    ? tickets.find((tk) => tk.id === selectedTicketId) || null
    : null;
  const qrTicket = qrTicketId ? tickets.find((tk) => tk.id === qrTicketId) || null : null;

  const pendingCounts = tickets.reduce(
    (acc, tk) => {
      const cat = getTicketPendingInfo(tk, stores, users).category;
      acc[cat] = (acc[cat] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  const filteredTickets =
    pendingFilter === 'all'
      ? tickets
      : tickets.filter((tk) => getTicketPendingInfo(tk, stores, users).category === pendingFilter);

  const filterOptions: {
    key: 'all' | PendingActionInfo['category'];
    label: string;
    count: number;
  }[] = [
    { key: 'all', label: 'All', count: tickets.length },
    { key: 'origin', label: 'Origin Store', count: pendingCounts.origin || 0 },
    { key: 'admin', label: 'Admin', count: pendingCounts.admin || 0 },
    { key: 'facilitating', label: 'Fac. Store', count: pendingCounts.facilitating || 0 },
    { key: 'driver', label: 'Driver', count: pendingCounts.driver || 0 },
    { key: 'destination', label: 'Final Dest.', count: pendingCounts.destination || 0 },
    { key: 'closed', label: 'Closed', count: pendingCounts.closed || 0 },
    { key: 'rejected', label: 'Cancelled', count: pendingCounts.rejected || 0 },
  ];

  const openInlineEditor = (tk: MovementTicket, target: HandoverTarget) => {
    if (handoverCtx?.ticketId === tk.id && handoverCtx?.target === target) {
      setHandoverCtx(null);
      return;
    }
    let initial: HandoverDetails | undefined;
    if (target === 'origin_person' && tk.originEmployee) {
      initial = { ...tk.originEmployee, handedOverAt: new Date().toISOString() };
    } else if (target === 'dest_person' && tk.destinationEmployee) {
      initial = { ...tk.destinationEmployee, handedOverAt: new Date().toISOString() };
    } else if (target === 'origin') {
      initial = tk.originHandover;
    } else if (target === 'dest') {
      initial = tk.destHandover;
    }
    setDraftHandover(initial || emptyHandover());
    setHandoverCtx({ ticketId: tk.id, target });
  };

  const getEditorLabel = (target: HandoverTarget, tk: MovementTicket) => {
    const { originFac, destFac } = getFacilitatingStores(tk);
    if (target === 'origin_person') return `Origin Contact Person — ${tk.origin}`;
    if (target === 'dest_person') return `Final Destination Contact Person — ${tk.destination}`;
    if (target === 'dest') return `Final Destination Facilitating Handover — ${destFac}`;
    return `Origin Facilitating Store Handover — ${originFac}`;
  };

  const handleOpenDetails = (ticketId: string) => {
    setSelectedTicketId(ticketId);
    setHandoverCtx(null);
  };

  const handleBackToList = () => {
    setSelectedTicketId(null);
    setHandoverCtx(null);
  };

  const handleDelete = (ticketId: string) => {
    onDeleteTicket(ticketId);
    if (selectedTicketId === ticketId) {
      setSelectedTicketId(null);
      setHandoverCtx(null);
    }
  };

  // Detail View when user clicks "Details"
  if (selectedTicket) {
    const tk = selectedTicket;
    const { originFac, destFac } = getFacilitatingStores(tk);
    const steps = getWorkflowSteps(Boolean(originFac), Boolean(destFac));
    const currentStage = getEffectiveWorkflowStage(tk);
    const currentIdx = Math.max(
      0,
      steps.findIndex((s) => s.id === currentStage)
    );
    const nextStep = currentIdx < steps.length - 1 ? steps[currentIdx + 1] : null;
    const isClosed = currentStage === 'closed' || tk.status === 'completed';
    const isCancelled = tk.status === 'cancelled';
    const isEditingThis = handoverCtx?.ticketId === tk.id;

    return (
      <div className="max-w-7xl mx-auto pb-12 space-y-6 print:p-0 print:m-0">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleBackToList}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to List</span>
              </button>
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 font-mono">
                  {String(tk.ticketNumber)}
                </h2>
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                  Raised: {formatTicketDateTime(tk.createdAt)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setQrTicketId(tk.id)}
                className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-300 text-slate-700 hover:text-blue-700 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5"
                title="View Ticket Voucher & QR Code"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR / PDF</span>
              </button>

              <select
                value={tk.assignedDriver || ''}
                onChange={(e) => onAssignDriver(tk.id, e.target.value)}
                disabled={isCancelled}
                aria-label="Assign driver"
                title={isCancelled ? 'Ticket is cancelled — driver assignment locked' : 'Assign driver'}
                className="px-3 py-1.5 bg-blue-50 border border-blue-200 rounded-xl text-xs font-medium text-blue-900 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <option value="">Assign Driver...</option>
                {drivers.map((d) => (
                  <option key={d.employeeId} value={d.fullName}>
                    {d.fullName}
                  </option>
                ))}
              </select>

              <select
                value={currentStage}
                onChange={(e) => onUpdateWorkflowStage(tk.id, e.target.value as WorkflowStage)}
                disabled={isCancelled}
                aria-label="Stage Order (Admin)"
                title={isCancelled ? 'Ticket is cancelled — stage order locked' : 'Change task order / stage (Admin only)'}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-800 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {steps.map((step) => (
                  <option key={step.id} value={step.id}>
                    Order: {step.label}
                  </option>
                ))}
              </select>

              {isCancelled ? (
                <span className="inline-flex items-center gap-1 px-3 py-1.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold">
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Cancelled</span>
                </span>
              ) : nextStep && tk.status !== 'rejected' ? (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      nextStep.id === 'handed_over_to_origin_facilitating' &&
                      !tk.originHandover
                    ) {
                      openInlineEditor(tk, 'origin');
                    } else if (nextStep.id === 'dropoff_facilitating' && !tk.destHandover) {
                      openInlineEditor(tk, 'dest');
                    } else {
                      onUpdateWorkflowStage(tk.id, nextStep.id);
                    }
                  }}
                  className={`px-3 py-1.5 text-white rounded-xl text-xs font-semibold transition-all flex items-center gap-1 shadow-xs ${
                    nextStep.id === 'closed'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-[#1e40af] hover:bg-blue-800'
                  }`}
                >
                  {nextStep.id === 'closed' ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Complete POD &amp; Close</span>
                    </>
                  ) : (
                    <>
                      <span>Next Stage</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              ) : isClosed ? (
                <span className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Closed</span>
                </span>
              ) : null}

              <button
                type="button"
                onClick={() => handleDelete(tk.id)}
                className="p-2 bg-red-50 hover:bg-red-100 text-red-700 rounded-xl transition-all"
                title="Delete"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <StatusProgressStepper ticket={tk} />
            <PendingActionBadge ticket={tk} stores={stores} users={users} />
          </div>

          <RouteMovementInfographic
            ticket={tk}
            stores={stores}
            users={users}
            onEditPerson={(target) => openInlineEditor(tk, target)}
          />

          <TicketTasksPanel
            ticket={tk}
            session={session}
            stores={stores}
            onConfirmTask={onConfirmTask}
            onCancelTicket={onCancelTicket}
            onReopenTicket={onReopenTicket}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1">
                {tk.properlyPacked ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-rose-500" />
                )}
                Packed: {tk.properlyPacked ? 'Yes' : 'No'}
              </span>
              <span className="inline-flex items-center gap-1">
                {tk.properlyMarked ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-rose-500" />
                )}
                Marked: {tk.properlyMarked ? 'Yes' : 'No'}
              </span>
              {tk.closedAt && (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Closed: {formatTicketDateTime(tk.closedAt)}
                </span>
              )}
              {tk.remarks && (
                <span>
                  <strong>Remarks:</strong> {String(tk.remarks)}
                </span>
              )}
            </div>

            {(originFac || destFac) && (
              <div className="flex flex-wrap items-center gap-2">
                {originFac && (
                  <button
                    type="button"
                    disabled={isCancelled}
                    onClick={() => openInlineEditor(tk, 'origin')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                      tk.originHandover
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>
                      {tk.originHandover
                        ? `Origin Handover: ${tk.originHandover.fullName} (Edit)`
                        : 'Origin Facilitating Handover'}
                    </span>
                  </button>
                )}
                {destFac && (
                  <button
                    type="button"
                    disabled={isCancelled}
                    onClick={() => openInlineEditor(tk, 'dest')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                      tk.destHandover
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-orange-50 border-orange-200 text-orange-800 hover:bg-orange-100'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>
                      {tk.destHandover
                        ? `Dest. Handover: ${tk.destHandover.fullName} (Edit)`
                        : 'Dest. Facilitating Handover'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Inline Employee ID / Number Form (directly inside the detail view — no popup) */}
          {isEditingThis && handoverCtx && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0c2340]">
                {getEditorLabel(handoverCtx.target, tk)}
              </p>
              <InlineHandoverForm
                value={draftHandover}
                users={users}
                onChange={setDraftHandover}
                showActions
                saveLabel="Save Details"
                onCancel={() => setHandoverCtx(null)}
                onSave={() => {
                  onSaveHandover(tk.id, handoverCtx.target, {
                    ...draftHandover,
                    handedOverAt: draftHandover.handedOverAt || new Date().toISOString(),
                  });
                  setHandoverCtx(null);
                }}
              />
            </div>
          )}
        </div>

        <TicketQrModal
          ticket={qrTicket}
          stores={stores}
          users={users}
          session={session}
          onClose={() => setQrTicketId(null)}
          onConfirmTask={onConfirmTask}
          onCancelTicket={onCancelTicket}
          onReopenTicket={onReopenTicket}
          onAdvanceWorkflow={onUpdateWorkflowStage}
        />
      </div>
    );
  }

  // Clean List View
  return (
    <div className="max-w-7xl mx-auto pb-12 space-y-6 print:p-0 print:m-0">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-xl">
              <Truck className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              {String(t.adminTickets)} ({tickets.length})
            </h2>
          </div>

          <TicketViewModeSwitcher value={viewMode} onChange={setViewMode} />
        </div>

        {tickets.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 mr-1">
              Pending With:
            </span>
            {filterOptions.map((opt) => {
              const active = pendingFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setPendingFilter(opt.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                    active
                      ? 'bg-[#0c2340] text-white border-[#0c2340]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    {opt.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {tickets.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            No movement tickets registered in the portal.
          </p>
        ) : filteredTickets.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            No tickets currently pending under this filter.
          </p>
        ) : (
          <TicketCollectionView
            tickets={filteredTickets}
            viewMode={viewMode}
            stores={stores}
            users={users}
            session={session}
            drivers={drivers}
            onSelectTicket={(tk) => handleOpenDetails(tk.id)}
            onAssignDriver={onAssignDriver}
            onConfirmTask={onConfirmTask}
            showActionButton
            actionLabel="Details"
          />
        )}
      </div>

      <TicketQrModal
        ticket={qrTicket}
        stores={stores}
        users={users}
        session={session}
        onClose={() => setQrTicketId(null)}
        onConfirmTask={onConfirmTask}
        onCancelTicket={onCancelTicket}
        onReopenTicket={onReopenTicket}
        onAdvanceWorkflow={onUpdateWorkflowStage}
      />
    </div>
  );
};
