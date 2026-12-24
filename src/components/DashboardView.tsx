import React, { useState, useMemo } from 'react';
import { MovementTicket, Language, UserSession, StoreItem, PortalUser, TicketTaskKey } from '../types';
import { translations } from '../i18n/translations';
import { Search } from 'lucide-react';
import { TicketQrModal } from './TicketQrCode';
import { isSessionInvolvedInTicket } from '../services/workflowTasks';
import {
  useTicketViewMode,
  TicketViewModeSwitcher,
  TicketCollectionView,
} from './TicketListViews';

interface DashboardViewProps {
  tickets: MovementTicket[];
  session: UserSession;
  stores?: StoreItem[];
  users?: PortalUser[];
  drivers?: PortalUser[];
  onAssignDriver?: (ticketId: string, driverName: string) => void;
  onConfirmTask?: (ticketId: string, taskKey: TicketTaskKey, note: string) => void;
  onCancelTicket?: (ticketId: string, reason: string) => void;
  onReopenTicket?: (ticketId: string) => void;
  onOpenTicketDetails?: (ticketNumber: string) => void;
  lang: Language;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  tickets,
  session,
  stores,
  users,
  drivers,
  onAssignDriver,
  onConfirmTask,
  onCancelTicket,
  onReopenTicket,
  onOpenTicketDetails,
  lang,
}) => {
  const t = translations[lang];
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useTicketViewMode('logistics_dashboard_view_mode', 'list');

  const scopedTickets = useMemo(() => {
    const list = tickets.filter((tk) => isSessionInvolvedInTicket(session, tk, stores));

    return [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [tickets, session, stores]);

  const myRequestsCount = scopedTickets.length;
  const openTicketsCount = scopedTickets.filter(
    (tk) => tk.status !== 'completed' && tk.status !== 'rejected' && tk.status !== 'cancelled'
  ).length;
  const awaitingAssignmentCount = scopedTickets.filter(
    (tk) =>
      !tk.assignedDriver &&
      tk.status !== 'completed' &&
      tk.status !== 'rejected' &&
      tk.status !== 'cancelled'
  ).length;
  const closedTicketsCount = scopedTickets.filter((tk) => tk.status === 'completed').length;

  const visibleTickets = useMemo(() => {
    return scopedTickets.filter((tk) => {
      if (
        statusFilter === 'open' &&
        (tk.status === 'completed' || tk.status === 'rejected' || tk.status === 'cancelled')
      ) {
        return false;
      }
      if (statusFilter === 'closed' && tk.status !== 'completed') {
        return false;
      }
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        tk.ticketNumber.toLowerCase().includes(q) ||
        tk.origin.toLowerCase().includes(q) ||
        tk.destination.toLowerCase().includes(q) ||
        (tk.assignedDriver && tk.assignedDriver.toLowerCase().includes(q))
      );
    });
  }, [scopedTickets, statusFilter, searchQuery]);

  const selectedTicket = selectedTicketId
    ? tickets.find((tk) => tk.id === selectedTicketId) || null
    : null;

  const handleViewTicket = (tk: MovementTicket) => {
    if (session.role === 'admin' && onOpenTicketDetails) {
      onOpenTicketDetails(tk.ticketNumber);
    } else {
      setSelectedTicketId(tk.id);
    }
  };

  return (
    <div className="max-w-7xl mx-auto pb-12 space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-slate-900">{t.dashboard}</h2>
          {session.role !== 'admin' && session.location && (
            <span className="text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1 rounded-full">
              {session.location}
              {session.store ? ` · ${session.store}` : ''}
            </span>
          )}
        </div>

        {/* Summary KPI Cards (clickable to filter list below) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`text-left border rounded-2xl p-5 shadow-sm transition-all ${
              statusFilter === 'all'
                ? 'bg-blue-50/60 border-blue-300'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100/70'
            }`}
          >
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
              {t.myRequests}
            </p>
            <h3 className="text-3xl font-extrabold text-slate-900">{myRequestsCount}</h3>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('open')}
            className={`text-left border rounded-2xl p-5 shadow-sm transition-all ${
              statusFilter === 'open'
                ? 'bg-amber-50/70 border-amber-300'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100/70'
            }`}
          >
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
              {t.openTickets}
            </p>
            <h3 className="text-3xl font-extrabold text-slate-900">{openTicketsCount}</h3>
          </button>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 shadow-sm">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
              {t.awaitingAssignment}
            </p>
            <h3 className="text-3xl font-extrabold text-slate-900">{awaitingAssignmentCount}</h3>
          </div>
        </div>

        {/* Raised Tickets List */}
        <div className="pt-4 border-t border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                {session.role === 'admin'
                  ? 'All Tickets'
                  : session.role === 'driver'
                    ? 'My Assigned Shipments'
                    : 'My Store Tickets & Movements'}{' '}
                ({visibleTickets.length})
              </h3>
              <div className="inline-flex items-center gap-1 ml-1">
                {(
                  [
                    { key: 'all', label: `All (${myRequestsCount})` },
                    { key: 'open', label: `Open (${openTicketsCount})` },
                    { key: 'closed', label: `Closed (${closedTicketsCount})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setStatusFilter(opt.key)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                      statusFilter === opt.key
                        ? 'bg-[#0c2340] text-white border-[#0c2340]'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {scopedTickets.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <TicketViewModeSwitcher value={viewMode} onChange={setViewMode} />
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search ticket, route, driver..."
                    className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            )}
          </div>

          {scopedTickets.length === 0 ? (
            <div className="py-10 text-center bg-slate-50 border border-dashed border-slate-200 rounded-2xl">
              <p className="text-sm font-medium text-slate-500">
                {session.role === 'driver'
                  ? 'No shipments assigned to you yet.'
                  : 'No tickets or movements found yet. Create one from New Ticket.'}
              </p>
            </div>
          ) : visibleTickets.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No tickets match your current filter or search.
            </p>
          ) : (
            <TicketCollectionView
              tickets={visibleTickets}
              viewMode={viewMode}
              stores={stores}
              users={users}
              session={session}
              drivers={drivers}
              onSelectTicket={handleViewTicket}
              onAssignDriver={onAssignDriver}
              onConfirmTask={onConfirmTask}
              showActionButton
              actionLabel="Details"
            />
          )}
        </div>
      </div>

      <TicketQrModal
        ticket={selectedTicket}
        stores={stores}
        users={users}
        session={session}
        onClose={() => setSelectedTicketId(null)}
        onConfirmTask={onConfirmTask}
        onCancelTicket={onCancelTicket}
        onReopenTicket={onReopenTicket}
      />
    </div>
  );
};
