import React from 'react';
import { MovementTicket, NotificationItem } from '../types';
import { Database, Download, Users, Store, Bell, FileText } from 'lucide-react';

interface FirebaseDatabaseCardProps {
  tickets: MovementTicket[];
  notifications: NotificationItem[];
  usersCount: number;
  storesCount: number;
  errorMessage?: string;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const FirebaseDatabaseCard: React.FC<FirebaseDatabaseCardProps> = ({
  tickets,
  notifications,
  usersCount,
  storesCount,
  errorMessage,
}) => {
  const logsCount = tickets.reduce((sum, tk) => sum + (tk.stageLogs?.length || 0), 0);

  const handleExportTickets = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `movement-tickets-${stamp}.csv`,
      [
        'Ticket No',
        'Origin',
        'Destination',
        'Origin Fac. Store',
        'Dest. Fac. Store',
        'Cartons',
        'Status',
        'Stage',
        'Driver',
        'Created By',
        'Created At',
        'Closed At',
        'Cancelled At',
        'Cancel Reason',
        'Remarks',
      ],
      tickets.map((tk) => [
        tk.ticketNumber,
        tk.origin,
        tk.destination,
        tk.originFacilitatingStore || '',
        tk.destFacilitatingStore || '',
        tk.cartons,
        tk.status,
        tk.workflowStage || 'ticket_raised',
        tk.assignedDriver || '',
        tk.createdBy,
        tk.createdAt,
        tk.closedAt || '',
        tk.cancelledAt || '',
        tk.cancelReason || '',
        tk.remarks || '',
      ])
    );
  };

  const handleExportLogs = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const rows: unknown[][] = [];
    tickets.forEach((tk) => {
      (tk.stageLogs || []).forEach((log) => {
        rows.push([
          tk.ticketNumber,
          log.step,
          log.actorRole,
          log.actorName,
          log.actorEmployeeId || '',
          log.timestamp,
          log.note || '',
        ]);
      });
    });
    downloadCsv(
      `movement-step-logs-${stamp}.csv`,
      ['Ticket No', 'Step', 'Actor Role', 'Actor Name', 'Emp ID', 'Timestamp', 'Note'],
      rows
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3.5 bg-[#0c2340] text-amber-400 rounded-2xl shadow-sm">
            <Database className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Firebase Firestore Cloud Database
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Quota-optimized cloud structure: Tickets, Step Logs & Notifications use bounded live streams + offline cache, while Stores, Locations, and Users are packed into compact docs (1 manifest check on refresh to save reads/writes).
            </p>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium break-words">
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <FileText className="w-3 h-3 text-blue-600" />
            Tickets
          </p>
          <p className="text-xl font-extrabold text-slate-900 mt-0.5">{tickets.length}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">{logsCount} step logs</p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <Bell className="w-3 h-3 text-amber-600" />
            Notifications
          </p>
          <p className="text-xl font-extrabold text-slate-900 mt-0.5">{notifications.length}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">Live synced</p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <Users className="w-3 h-3 text-emerald-600" />
            Users Roster
          </p>
          <p className="text-xl font-extrabold text-slate-900 mt-0.5">{usersCount}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">Synced to cloud</p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <Store className="w-3 h-3 text-indigo-600" />
            Active Stores
          </p>
          <p className="text-xl font-extrabold text-slate-900 mt-0.5">{storesCount}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">Synced to cloud</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          onClick={handleExportTickets}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#0c2340] hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Tickets (CSV / Excel)</span>
        </button>

        <button
          type="button"
          onClick={handleExportLogs}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Step Logs (CSV / Excel)</span>
        </button>
      </div>
    </div>
  );
};
