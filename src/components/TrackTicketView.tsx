import React, { useState, useEffect } from 'react';
import { MovementTicket, Language, StoreItem, PortalUser, UserSession, TicketTaskKey } from '../types';
import { translations } from '../i18n/translations';
import { Search, User, QrCode, CalendarClock, Truck, CheckCircle2 } from 'lucide-react';
import { TicketQrImage, TicketQrModal, buildTicketQrPayload } from './TicketQrCode';
import { TicketTasksPanel } from './TicketTasksPanel';
import {
  RouteMovementInfographic,
  StatusProgressStepper,
  PendingActionBadge,
  formatTicketDateTime,
} from './MovementInfographic';
import { isSessionInvolvedInTicket } from '../services/workflowTasks';

interface TrackTicketViewProps {
  tickets: MovementTicket[];
  stores: StoreItem[];
  users?: PortalUser[];
  session: UserSession;
  onConfirmTask?: (ticketId: string, taskKey: TicketTaskKey, note: string) => void;
  onCancelTicket?: (ticketId: string, reason: string) => void;
  onReopenTicket?: (ticketId: string) => void;
  focusTicket?: { ticketNumber: string; nonce: number } | null;
  onClearFocusTicket?: () => void;
  lang: Language;
}

export const TrackTicketView: React.FC<TrackTicketViewProps> = ({
  tickets,
  stores,
  users,
  session,
  onConfirmTask,
  onCancelTicket,
  onReopenTicket,
  focusTicket,
  onClearFocusTicket,
  lang,
}) => {
  const t = translations[lang];
  const [query, setQuery] = useState('');
  const [matchedIds, setMatchedIds] = useState<string[] | null>(null);
  const [qrTicketId, setQrTicketId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusTicket?.ticketNumber) return;
    const targetNo = focusTicket.ticketNumber.trim().toLowerCase();
    setQuery(focusTicket.ticketNumber.trim());
    const results = tickets.filter(
      (tk) => tk.ticketNumber.trim().toLowerCase() === targetNo
    );
    setMatchedIds(results.map((r) => r.id));
    onClearFocusTicket?.();
  }, [focusTicket, tickets, onClearFocusTicket]);

  const visibleBaseTickets =
    session.role === 'admin'
      ? tickets
      : tickets.filter((tk) => isSessionInvolvedInTicket(session, tk, stores));

  const searchResult =
    matchedIds === null
      ? [...visibleBaseTickets].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )
      : tickets.filter((tk) => matchedIds.includes(tk.id));
  const qrTicket = qrTicketId ? tickets.find((tk) => tk.id === qrTicketId) || null : null;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      setMatchedIds(null);
      return;
    }
    const q = query.toLowerCase();
    const results = visibleBaseTickets.filter(
      (tk) =>
        tk.ticketNumber.toLowerCase().includes(q) ||
        tk.origin.toLowerCase().includes(q) ||
        tk.destination.toLowerCase().includes(q) ||
        (tk.originFacilitatingStore && tk.originFacilitatingStore.toLowerCase().includes(q)) ||
        (tk.destFacilitatingStore && tk.destFacilitatingStore.toLowerCase().includes(q)) ||
        (tk.store && tk.store.toLowerCase().includes(q))
    );
    setMatchedIds(results.map((r) => r.id));
  };

  return (
    <div className="max-w-7xl mx-auto pb-12 space-y-6 print:p-0 print:m-0">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6 print:hidden">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-xl">
            <Truck className="w-5 h-5" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">{String(t.trackAnyTicket)}</h2>
        </div>

        <form onSubmit={handleSearch} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              {String(t.ticketNumberOrLocation)}
            </label>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. MVT-1049 or Mall of Oman"
              className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
            />
          </div>

          <button
            type="submit"
            className="px-6 py-3 bg-[#1e40af] hover:bg-blue-800 text-white font-semibold rounded-xl text-sm shadow-md transition-all flex items-center gap-2"
          >
            <Search className="w-4 h-4" />
            <span>{String(t.search)}</span>
          </button>
        </form>

        {searchResult !== null && (
          <div className="pt-6 border-t border-slate-200 space-y-4">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
              {matchedIds === null
                ? session.role === 'admin'
                  ? `All Tickets (${searchResult.length})`
                  : `My Tickets & Pending Status (${searchResult.length})`
                : `Search Results (${searchResult.length})`}
            </h3>
            {searchResult.length === 0 ? (
              <p className="text-sm text-slate-500">
                {matchedIds === null
                  ? 'No tickets or movements found for your account yet.'
                  : 'No tickets found matching your query.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {searchResult.map((tk) => (
                  <div
                    key={tk.id}
                    className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center gap-5">
                      <div className="flex-1 space-y-3 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setQrTicketId(tk.id)}
                              className="font-mono font-extrabold text-blue-700 hover:underline text-base"
                            >
                              {String(tk.ticketNumber)}
                            </button>
                            <StatusProgressStepper ticket={tk} />
                          </div>

                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                            <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                            Raised: {formatTicketDateTime(tk.createdAt)}
                          </span>
                        </div>

                        <PendingActionBadge ticket={tk} stores={stores} users={users} compact />

                        <RouteMovementInfographic ticket={tk} stores={stores} users={users} compact />

                        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 px-1">
                          <span className="inline-flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            <strong>By:</strong> {String(tk.createdBy)}
                            {tk.createdByEmployeeId ? ` (${tk.createdByEmployeeId})` : ''}
                            {tk.createdByDesignation ? ` · ${tk.createdByDesignation}` : ''}
                            {tk.createdByMobile ? ` · ${tk.createdByMobile}` : ''}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-slate-400" />
                            <strong>Driver:</strong> {tk.assignedDriver || 'Pending Assignment'}
                          </span>
                          {tk.closedAt && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Closed: {formatTicketDateTime(tk.closedAt)}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setQrTicketId(tk.id)}
                        className="shrink-0 flex flex-col items-center gap-1 p-2.5 bg-white border border-slate-200 hover:border-blue-400 rounded-xl transition-all self-center"
                        title="Open Ticket Voucher & QR Code"
                      >
                        <TicketQrImage value={buildTicketQrPayload(tk)} size={88} />
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700">
                          <QrCode className="w-3 h-3" />
                          View / Print PDF
                        </span>
                      </button>
                    </div>

                    <TicketTasksPanel
                      ticket={tk}
                      session={session}
                      stores={stores}
                      onConfirmTask={onConfirmTask}
                      onCancelTicket={onCancelTicket}
                      onReopenTicket={onReopenTicket}
                      compact
                    />
                  </div>
                ))}
              </div>
            )}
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
      />
    </div>
  );
};
