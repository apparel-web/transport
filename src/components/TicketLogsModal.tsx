import React from 'react';
import { MovementTicket, PortalUser, StoreItem } from '../types';
import {
  buildTicketLogSummary,
  downloadTicketLogsPdf,
  ComputedTicketLogRow,
  TicketLogRouteNode,
} from '../services/ticketLogs';
import {
  X,
  Download,
  History,
  MessageSquare,
  CheckCircle2,
  Timer,
  AlertTriangle,
  ArrowRight,
  Layers,
  Gauge,
  Ban,
  Clock,
  User,
} from 'lucide-react';

interface TicketLogsModalProps {
  ticket: MovementTicket | null;
  stores?: StoreItem[];
  users?: PortalUser[];
  onClose: () => void;
}

const NODE_DOT_CLASSES: Record<ComputedTicketLogRow['severity'], string> = {
  start: 'bg-slate-600 text-white',
  fast: 'bg-emerald-500 text-white',
  normal: 'bg-blue-500 text-white',
  warn: 'bg-amber-500 text-white',
  slow: 'bg-rose-500 text-white',
};

const BAR_FILL_CLASSES: Record<ComputedTicketLogRow['severity'], string> = {
  start: 'bg-slate-400',
  fast: 'bg-emerald-500',
  normal: 'bg-blue-500',
  warn: 'bg-amber-500',
  slow: 'bg-rose-500',
};

const DIFF_BADGE_CLASSES: Record<ComputedTicketLogRow['severity'], string> = {
  start: 'bg-slate-100 text-slate-600 border-slate-200',
  fast: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  normal: 'bg-blue-50 text-blue-700 border-blue-200',
  warn: 'bg-amber-50 text-amber-800 border-amber-200',
  slow: 'bg-rose-50 text-rose-700 border-rose-200',
};

const ROUTE_TONE_CLASSES: Record<TicketLogRouteNode['tone'], string> = {
  origin: 'bg-blue-50 border-blue-200 text-blue-700',
  origin_fac: 'bg-amber-50 border-amber-200 text-amber-700',
  dest_fac: 'bg-orange-50 border-orange-200 text-orange-700',
  destination: 'bg-emerald-50 border-emerald-200 text-emerald-700',
};

export const TicketLogsModal: React.FC<TicketLogsModalProps> = ({
  ticket,
  stores,
  users,
  onClose,
}) => {
  if (!ticket) return null;

  const summary = buildTicketLogSummary(ticket);
  const timedRows = summary.rows.filter((r) => (r.diffMs || 0) > 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-5xl w-full overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dark Navy Infographic Header */}
        <div className="bg-[#0c2340] text-white px-5 py-4 border-b-4 border-amber-500 flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="p-1.5 bg-amber-500/20 border border-amber-400/40 text-amber-300 rounded-lg">
                <History className="w-4 h-4" />
              </span>
              <h3 className="text-base font-bold tracking-tight">
                Infographic Step Logs &amp; Time Report
              </h3>
              <span
                data-ticket-number={ticket.ticketNumber}
                title="Right-click to copy ticket number"
                className="font-mono font-extrabold text-sm bg-white/15 border border-white/25 px-2.5 py-0.5 rounded-lg cursor-copy"
              >
                {ticket.ticketNumber}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wider ${
                  summary.statusLabel === 'Completed'
                    ? 'bg-emerald-500 text-white'
                    : summary.statusLabel === 'Cancelled'
                      ? 'bg-rose-500 text-white'
                      : 'bg-blue-500 text-white'
                }`}
              >
                {summary.statusLabel === 'Completed' ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : summary.statusLabel === 'Cancelled' ? (
                  <Ban className="w-3 h-3" />
                ) : (
                  <Clock className="w-3 h-3" />
                )}
                <span>{summary.statusLabel}</span>
              </span>
            </div>
            <p className="text-xs text-slate-300 break-words">
              {ticket.cartons} Cartons · Driver: {ticket.assignedDriver || 'Pending'} · Raised By:{' '}
              {ticket.createdBy || '—'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close logs"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Infographic Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5 bg-slate-50/50">
          {/* 1. KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 border-l-4 border-l-[#1e40af] rounded-xl p-3.5 shadow-2xs">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Timer className="w-3 h-3 text-blue-700" />
                Total Time Taken
              </p>
              <p className="text-xl font-extrabold text-slate-900 mt-1">{summary.totalLabel}</p>
              <p className="text-[10.5px] text-slate-500 mt-0.5">
                {summary.isComplete ? 'Raised → Completed' : 'Raised → Latest Step'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 border-l-4 border-l-slate-700 rounded-xl p-3.5 shadow-2xs">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Layers className="w-3 h-3 text-slate-700" />
                Total Steps
              </p>
              <p className="text-xl font-extrabold text-slate-900 mt-1">{summary.rows.length}</p>
              <p className="text-[10.5px] text-slate-500 mt-0.5">Chronological milestones</p>
            </div>

            <div className="bg-white border border-slate-200 border-l-4 border-l-amber-500 rounded-xl p-3.5 shadow-2xs min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-amber-600" />
                Longest Delay
              </p>
              <p className="text-xl font-extrabold text-slate-900 mt-1">
                {summary.bottleneckRow ? summary.bottleneckRow.diffLabel : '—'}
              </p>
              <p
                className="text-[10.5px] text-slate-500 mt-0.5 truncate"
                title={summary.bottleneckRow?.step || ''}
              >
                {summary.bottleneckRow
                  ? `Step #${summary.bottleneckRow.index} · ${summary.bottleneckRow.step}`
                  : 'No delay recorded'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 border-l-4 border-l-emerald-500 rounded-xl p-3.5 shadow-2xs">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Gauge className="w-3 h-3 text-emerald-600" />
                Avg. Per Step
              </p>
              <p className="text-xl font-extrabold text-slate-900 mt-1">{summary.avgStepLabel}</p>
              <p className="text-[10.5px] text-slate-500 mt-0.5">Time between logged steps</p>
            </div>
          </div>

          {/* 2. Connected Route Flow Graphic */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Route Flow
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {summary.routeNodes.map((node, idx) => (
                <React.Fragment key={`${node.tone}_${idx}`}>
                  <div
                    className={`flex-1 min-w-[140px] border rounded-lg px-3 py-2 ${ROUTE_TONE_CLASSES[node.tone]}`}
                  >
                    <p className="text-[9.5px] font-extrabold uppercase tracking-wider opacity-80">
                      {node.label}
                    </p>
                    <p className="text-xs font-bold text-slate-900 truncate" title={node.name}>
                      {node.name}
                    </p>
                  </div>
                  {idx < summary.routeNodes.length - 1 && (
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* 3. Stacked Time Breakdown Infographic Bar */}
          {summary.totalMs !== null && summary.totalMs > 0 && timedRows.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Step Time Breakdown (% of {summary.totalLabel})
                </p>
                <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-semibold text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" /> ≤ 30m
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-blue-500" /> ≤ 2h
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-500" /> 2–4h
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-rose-500" /> &gt; 4h
                  </span>
                </div>
              </div>

              <div className="w-full h-7 rounded-lg bg-slate-100 overflow-hidden flex border border-slate-200">
                {timedRows.map((row) => {
                  const widthPct = Math.max(
                    3,
                    ((row.diffMs || 0) / (summary.totalMs || 1)) * 100
                  );
                  return (
                    <div
                      key={`bar_${row.id}`}
                      style={{ width: `${widthPct}%` }}
                      title={`#${row.index} ${row.step} — ${row.diffLabel} (${row.percentOfTotal}%)`}
                      className={`${BAR_FILL_CLASSES[row.severity]} h-full flex items-center justify-center text-[10px] font-bold text-white border-r border-white/40 last:border-r-0 overflow-hidden whitespace-nowrap px-1`}
                    >
                      {widthPct >= 14 ? `#${row.index} · ${row.diffLabel}` : ''}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Vertical Connected Infographic Timeline List View */}
          <div className="space-y-2.5">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-600 px-0.5">
              Step-by-Step Timeline
            </p>

            <div className="relative space-y-2.5">
              {summary.rows.map((row, idx) => (
                <div key={row.id} className="relative flex items-stretch gap-3">
                  {/* Left Timeline Rail + Numbered Node */}
                  <div className="flex flex-col items-center shrink-0 w-8">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shadow-xs z-10 mt-2.5 ${NODE_DOT_CLASSES[row.severity]}`}
                    >
                      {row.index}
                    </div>
                    {idx < summary.rows.length - 1 && (
                      <div className="w-0.5 flex-1 bg-slate-300 mt-1 -mb-3" />
                    )}
                  </div>

                  {/* Step Infographic Row Card */}
                  <div
                    className={`flex-1 min-w-0 bg-white border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-shadow ${
                      row.isBottleneck
                        ? 'border-amber-300 ring-1 ring-amber-200/70 bg-amber-50/20'
                        : 'border-slate-200 hover:shadow-xs'
                    }`}
                  >
                    {/* Step & Actor */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-bold text-slate-900 leading-snug">
                          {row.step}
                        </p>
                        {row.isBottleneck && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-amber-100 border border-amber-300 text-amber-900 rounded-md text-[9.5px] font-extrabold uppercase tracking-wider">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            Longest Delay
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-600 flex flex-wrap items-center gap-1.5">
                        <User className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="font-semibold text-slate-700">{row.actorRole}</span>
                        <span className="text-slate-400">·</span>
                        <span>
                          {row.actorName}
                          {row.actorEmployeeId ? ` (${row.actorEmployeeId})` : ''}
                        </span>
                      </p>

                      {row.note && (
                        <p className="inline-flex items-start gap-1 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                          <MessageSquare className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                          <span className="break-words">{row.note}</span>
                        </p>
                      )}
                    </div>

                    {/* Date (DD-MM-YYYY) & Time (12H AM/PM) */}
                    <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end gap-2 sm:gap-0.5">
                      <span className="font-mono text-[11px] font-semibold text-slate-600">
                        {row.dateStr}
                      </span>
                      <span className="font-mono text-xs font-extrabold text-[#1e40af]">
                        {row.timeStr}
                      </span>
                    </div>

                    {/* Elapsed Time Pill + Mini Proportional Bar */}
                    <div className="sm:w-36 shrink-0 flex sm:flex-col items-center sm:items-end gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-extrabold ${DIFF_BADGE_CLASSES[row.severity]}`}
                        >
                          {row.diffLabel}
                        </span>
                        {row.percentOfTotal > 0 && (
                          <span className="text-[10px] font-bold text-slate-500">
                            {row.percentOfTotal}%
                          </span>
                        )}
                      </div>
                      <div className="w-24 sm:w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${BAR_FILL_CLASSES[row.severity]}`}
                          style={{
                            width: `${row.percentOfTotal > 0 ? Math.max(6, row.percentOfTotal) : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <span className="text-[11px] text-slate-500">
            Tip: Right-click any ticket number anywhere in the app to copy it.
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => downloadTicketLogsPdf(ticket, stores, users)}
              className="px-5 py-2 bg-[#1e40af] hover:bg-blue-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Infographic PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
