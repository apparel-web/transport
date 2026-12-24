import React, { useState, useMemo } from 'react';
import {
  MovementTicket,
  Language,
  PortalUser,
  StoreItem,
  UserSession,
  TicketTaskKey,
} from '../types';
import { translations } from '../i18n/translations';
import {
  Download,
  Filter,
  Truck,
  Package,
  Clock,
  CheckCircle2,
  ExternalLink,
  History,
} from 'lucide-react';
import { TicketQrModal } from './TicketQrCode';
import { TicketLogsModal } from './TicketLogsModal';
import {
  PendingActionBadge,
  getTicketPendingInfo,
  formatTicketDateTime,
} from './MovementInfographic';
import {
  useTicketViewMode,
  TicketViewModeSwitcher,
  TicketCollectionView,
} from './TicketListViews';

interface ReportsViewProps {
  tickets: MovementTicket[];
  drivers: PortalUser[];
  stores: StoreItem[];
  users?: PortalUser[];
  session?: UserSession;
  onAssignDriver?: (ticketId: string, driverName: string) => void;
  onConfirmTask?: (ticketId: string, taskKey: TicketTaskKey, note: string) => void;
  lang: Language;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  tickets,
  drivers,
  stores,
  users,
  session,
  onAssignDriver,
  onConfirmTask,
  lang,
}) => {
  const t = translations[lang];
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedDriver, setSelectedDriver] = useState('All');
  const [appliedFilters, setAppliedFilters] = useState({ fromDate: '', toDate: '', driver: 'All' });
  const [selectedTicket, setSelectedTicket] = useState<MovementTicket | null>(null);
  const [logsTicket, setLogsTicket] = useState<MovementTicket | null>(null);
  const [viewMode, setViewMode] = useTicketViewMode('logistics_reports_view_mode_v2', 'list');

  const filteredTickets = useMemo(() => {
    return tickets.filter((tk) => {
      const tkDate = (tk.createdAt || '').slice(0, 10);
      if (appliedFilters.fromDate && tkDate < appliedFilters.fromDate) return false;
      if (appliedFilters.toDate && tkDate > appliedFilters.toDate) return false;
      if (appliedFilters.driver !== 'All' && tk.assignedDriver !== appliedFilters.driver) return false;
      return true;
    });
  }, [tickets, appliedFilters]);

  const totalCartons = useMemo(
    () => filteredTickets.reduce((sum, tk) => sum + (Number(tk.cartons) || 0), 0),
    [filteredTickets]
  );

  const pendingAcknowledgments = filteredTickets.filter(
    (tk) => tk.status !== 'completed' && tk.status !== 'rejected' && tk.status !== 'cancelled'
  );

  const completedCount = filteredTickets.filter((tk) => tk.status === 'completed').length;

  const handleApplyFilters = () => {
    setAppliedFilters({ fromDate, toDate, driver: selectedDriver });
  };

  const handleExportCsv = () => {
    if (filteredTickets.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Ticket No',
      'Origin',
      'Final Destination',
      'Facilitating Store',
      'Cartons',
      'Packed',
      'Marked',
      'Driver',
      'Status',
      'Pending Step',
      'Pending With',
      'Created By',
      'Raised Date & Time',
    ];
    const rows = filteredTickets.map((tk) => {
      const pending = getTicketPendingInfo(tk, stores, users);
      return [
        esc(tk.ticketNumber),
        esc(tk.origin),
        esc(tk.destination),
        esc(tk.store),
        tk.cartons,
        tk.properlyPacked ? 'Yes' : 'No',
        tk.properlyMarked ? 'Yes' : 'No',
        esc(tk.assignedDriver || 'Unassigned'),
        esc(tk.status),
        esc(pending.pendingStepLabel),
        esc(pending.isClosed ? 'Completed' : `${pending.pendingWithRole}: ${pending.pendingWithName}`),
        esc(tk.createdBy),
        esc(formatTicketDateTime(tk.createdAt)),
      ];
    });

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `logistics_report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto pb-12 space-y-6 print:p-0 print:m-0">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6 print:hidden">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-xl">
            <Truck className="w-5 h-5" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">{t.driverPerformance}</h2>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center gap-3">
            <div className="p-2.5 bg-blue-100 text-blue-700 rounded-xl">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Movements
              </p>
              <p className="text-2xl font-extrabold text-slate-900">{filteredTickets.length}</p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center gap-3">
            <div className="p-2.5 bg-amber-100 text-amber-700 rounded-xl">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Total Cartons
              </p>
              <p className="text-2xl font-extrabold text-slate-900">{totalCartons}</p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center gap-3">
            <div className="p-2.5 bg-indigo-100 text-indigo-700 rounded-xl">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Pending / Active
              </p>
              <p className="text-2xl font-extrabold text-slate-900">
                {pendingAcknowledgments.length}
              </p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center gap-3">
            <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-xl">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Completed
              </p>
              <p className="text-2xl font-extrabold text-slate-900">{completedCount}</p>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              {t.fromDate}
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              {t.toDate}
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              {t.driver}
            </label>
            <select
              value={selectedDriver}
              onChange={(e) => setSelectedDriver(e.target.value)}
              className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
            >
              <option value="All">All</option>
              {drivers.map((d) => (
                <option key={d.employeeId} value={d.fullName}>
                  {d.fullName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            onClick={handleApplyFilters}
            className="px-5 py-2.5 bg-[#1e40af] hover:bg-blue-800 text-white font-semibold rounded-xl text-sm shadow-md transition-all flex items-center gap-2"
          >
            <Filter className="w-4 h-4" />
            <span>{t.applyFilters}</span>
          </button>

          <button
            onClick={handleExportCsv}
            disabled={filteredTickets.length === 0}
            className="px-5 py-2.5 bg-slate-700 hover:bg-slate-800 disabled:bg-slate-400 text-white font-semibold rounded-xl text-sm shadow-md transition-all flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>{t.exportCsv}</span>
          </button>
        </div>

        {/* Tickets Section with 4 View Modes */}
        <div className="pt-6 border-t border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">
              Tickets ({filteredTickets.length})
            </h3>

            <TicketViewModeSwitcher value={viewMode} onChange={setViewMode} />
          </div>

          {filteredTickets.length === 0 ? (
            <p className="text-sm text-slate-500">No assignments in selected period.</p>
          ) : (
            <TicketCollectionView
              tickets={filteredTickets}
              viewMode={viewMode}
              stores={stores}
              users={users}
              session={session}
              drivers={drivers}
              onSelectTicket={setSelectedTicket}
              onAssignDriver={onAssignDriver}
              onConfirmTask={onConfirmTask}
              onOpenLogs={setLogsTicket}
            />
          )}

          {/* Pending Acknowledgments (clickable ticket numbers) */}
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              {t.pendingAcknowledgments} ({pendingAcknowledgments.length})
            </h3>
            {pendingAcknowledgments.length === 0 ? (
              <p className="text-xs text-slate-500">None</p>
            ) : (
              <ul className="space-y-2 text-xs text-slate-600">
                {pendingAcknowledgments.map((tk) => {
                  const pending = getTicketPendingInfo(tk, stores, users);
                  return (
                    <li
                      key={tk.id}
                      className="flex flex-col gap-1.5 bg-amber-50/60 border border-amber-200 rounded-xl px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedTicket(tk)}
                            className="font-mono font-bold text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{tk.ticketNumber}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                          <span>·</span>
                          <span>
                            <strong>{tk.origin}</strong> → <strong>{tk.destination}</strong>
                          </span>
                          <span className="text-slate-500">({formatTicketDateTime(tk.createdAt)})</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 bg-white border border-amber-300 text-amber-800 rounded-full font-semibold text-[10px]">
                            {pending.pendingWithRole}
                          </span>
                          <button
                            type="button"
                            onClick={() => setLogsTicket(tk)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 rounded-lg font-semibold text-[10px] transition-colors cursor-pointer"
                            title="View step-by-step time logs & PDF"
                          >
                            <History className="w-3 h-3" />
                            <span>Logs</span>
                          </button>
                        </div>
                      </div>
                      <PendingActionBadge ticket={tk} stores={stores} users={users} compact />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      <TicketQrModal
        ticket={selectedTicket}
        stores={stores}
        users={users}
        session={session}
        onClose={() => setSelectedTicket(null)}
        onConfirmTask={onConfirmTask}
      />

      <TicketLogsModal
        ticket={logsTicket}
        stores={stores}
        users={users}
        onClose={() => setLogsTicket(null)}
      />
    </div>
  );
};
