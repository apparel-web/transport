import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Printer,
  X,
  QrCode,
  Package,
  Truck,
  CalendarClock,
  CheckCircle2,
  XCircle,
  Loader2,
  User,
} from 'lucide-react';
import { MovementTicket, StoreItem, WorkflowStage, PortalUser, UserSession, TicketTaskKey } from '../types';
import {
  RouteMovementInfographic,
  StatusProgressStepper,
  PendingActionBadge,
  formatTicketDateTime,
  getFacilitatingStores,
  getWorkflowSteps,
  getEffectiveWorkflowStage,
} from './MovementInfographic';
import { TicketTasksPanel } from './TicketTasksPanel';
import { downloadTicketPdf } from '../services/ticketPdfService';

/**
 * Formats the QR code payload so scanning reveals full shipment details:
 * Origin, optional Facilitating Store(s), Final Destination, Total Cartons, Ticket No, and Date/Time.
 */
export function buildTicketQrPayload(ticket: MovementTicket): string {
  const { originFac, destFac } = getFacilitatingStores(ticket);
  const lines = [`Origin: ${ticket.origin}`];
  if (originFac) lines.push(`Facilitating Store (Origin): ${originFac}`);
  if (destFac) lines.push(`Facilitating Store (Dest.): ${destFac}`);
  lines.push(
    `Final Destination: ${ticket.destination}`,
    `Total Cartons: ${ticket.cartons}`,
    `Ticket No: ${ticket.ticketNumber}`,
    `Raised At: ${formatTicketDateTime(ticket.createdAt)}`
  );
  if (ticket.closedAt) {
    lines.push(`Closed At: ${formatTicketDateTime(ticket.closedAt)}`);
  }
  return lines.join('\n');
}

interface TicketQrImageProps {
  value: string;
  size?: number;
  className?: string;
}

/**
 * Generates a scannable offline QR code image (PNG data URL).
 */
export const TicketQrImage: React.FC<TicketQrImageProps> = ({
  value,
  size = 140,
  className = '',
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: Math.max(size * 3, 420),
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0c2340',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        className={`bg-slate-100 border border-slate-200 rounded-lg flex items-center justify-center text-[10px] font-mono text-slate-400 ${className}`}
        style={{ width: size, height: size }}
      >
        QR
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt="Ticket QR Code"
      width={size}
      height={size}
      className={`rounded-lg border border-slate-200 bg-white p-1 ${className}`}
    />
  );
};

interface TicketPrintVoucherProps {
  ticket: MovementTicket;
  stores?: StoreItem[];
  users?: PortalUser[];
  printedAt: string;
  fallbackEmail?: string;
  fallbackMobile?: string;
}

/**
 * Single clean Ticket Voucher with zero duplicate store names:
 * - Connected 3-stage flow: Origin -> Facilitating Store -> Final Destination (with contacts inline)
 * - QR Code beside Shipment Summary
 */
export const TicketPrintVoucher: React.FC<TicketPrintVoucherProps> = ({
  ticket,
  stores,
  users,
  printedAt,
  fallbackEmail,
  fallbackMobile,
}) => {
  const raisedFormatted = formatTicketDateTime(ticket.createdAt);
  const qrPayload = buildTicketQrPayload(ticket);

  return (
    <div className="bg-white border border-slate-300 rounded-2xl overflow-hidden text-slate-800 shadow-sm">
      {/* Top Navy Header */}
      <div className="bg-[#0c2340] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-b-4 border-amber-500">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-amber-500 rounded-xl text-[#0c2340] shrink-0">
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-400">
              Logistics Movement Portal
            </p>
            <h2 className="text-xl font-extrabold tracking-tight mt-0.5">
              SHIPMENT MOVEMENT TICKET
            </h2>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-wider text-slate-300">Ticket Number</p>
          <p className="font-mono text-2xl font-extrabold tracking-wider text-white">
            {ticket.ticketNumber}
          </p>
          <span className="inline-block mt-1 px-2.5 py-0.5 bg-amber-500 text-[#0c2340] rounded-full text-[10px] font-bold uppercase tracking-wider">
            {ticket.status.replace('_', ' ')}
          </span>
        </div>
      </div>

      {/* Main Content */}
      <div className="p-5 sm:p-6 space-y-5">
        {/* Progress Stepper */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StatusProgressStepper ticket={ticket} />
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
            <span className="flex items-center gap-1">
              <CalendarClock className="w-3.5 h-3.5 text-blue-700" />
              Raised: {raisedFormatted}
            </span>
            {ticket.closedAt && (
              <span className="flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Closed: {formatTicketDateTime(ticket.closedAt)}
              </span>
            )}
          </div>
        </div>

        <PendingActionBadge ticket={ticket} stores={stores} users={users} compact />

        {/* Single Unified Connected Route Flow with Store Contacts Inline */}
        <RouteMovementInfographic
          ticket={ticket}
          stores={stores}
          users={users}
          showContacts
          fallbackOriginMobile={fallbackMobile}
          fallbackOriginEmail={fallbackEmail}
        />

        {/* Shipment Summary + QR Code (side by side, zero duplicate locations) */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-4 items-center">
          <div className="border border-slate-200 bg-slate-50 rounded-2xl p-4 space-y-3 text-xs text-slate-700">
            <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#0c2340] border-b border-slate-200 pb-1.5">
              Shipment Check &amp; Details
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="flex items-center gap-1.5">
                <Package className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  <strong>Cartons:</strong> {ticket.cartons}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {ticket.properlyPacked ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                )}
                <span>
                  <strong>Packed:</strong> {ticket.properlyPacked ? 'Yes' : 'No'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {ticket.properlyMarked ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                )}
                <span>
                  <strong>Marked:</strong> {ticket.properlyMarked ? 'Yes' : 'No'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-400" />
                <strong>Created By:</strong> {ticket.createdBy}
                {ticket.createdByEmployeeId ? ` (${ticket.createdByEmployeeId})` : ''}
                {ticket.createdByDesignation ? ` · ${ticket.createdByDesignation}` : ''}
                {ticket.createdByMobile ? ` · ${ticket.createdByMobile}` : ''}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5 text-slate-400" />
                <strong>Printed:</strong> {printedAt}
              </span>
            </div>
            {ticket.remarks && (
              <p className="pt-2 border-t border-slate-200">
                <strong>Remarks:</strong> {ticket.remarks}
              </p>
            )}
          </div>

          <div className="flex flex-col items-center justify-center bg-slate-50 border border-slate-200 rounded-2xl p-3 mx-auto">
            <TicketQrImage value={qrPayload} size={128} />
            <span className="mt-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1">
              <QrCode className="w-3 h-3 text-blue-700" />
              Scan Shipment QR
            </span>
          </div>
        </div>

        {/* Handover Signature Blocks */}
        <div className="grid grid-cols-3 gap-4 pt-4">
          <div className="text-center">
            <div className="border-t border-slate-400 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
              Origin Handover Sign
            </div>
          </div>
          <div className="text-center">
            <div className="border-t border-slate-400 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
              Driver Signature
            </div>
          </div>
          <div className="text-center">
            <div className="border-t border-slate-400 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
              Destination Receiver
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface TicketQrModalProps {
  ticket: MovementTicket | null;
  stores?: StoreItem[];
  users?: PortalUser[];
  session?: UserSession;
  onClose: () => void;
  onConfirmTask?: (ticketId: string, taskKey: TicketTaskKey, note: string) => void;
  onCancelTicket?: (ticketId: string, reason: string) => void;
  onReopenTicket?: (ticketId: string) => void;
  onAdvanceWorkflow?: (ticketId: string, nextStage: WorkflowStage) => void;
  fallbackEmail?: string;
  fallbackMobile?: string;
}

export const TicketQrModal: React.FC<TicketQrModalProps> = ({
  ticket,
  stores,
  users,
  session,
  onClose,
  onConfirmTask,
  onCancelTicket,
  onReopenTicket,
  onAdvanceWorkflow,
  fallbackEmail,
  fallbackMobile,
}) => {
  const [printedAt, setPrintedAt] = useState(() => formatTicketDateTime(new Date().toISOString()));
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    if (ticket) {
      setPrintedAt(formatTicketDateTime(new Date().toISOString()));
    }
  }, [ticket]);

  if (!ticket) return null;

  const handleDownloadPdf = async () => {
    setIsDownloading(true);
    try {
      setPrintedAt(formatTicketDateTime(new Date().toISOString()));
      await downloadTicketPdf(ticket, fallbackEmail, fallbackMobile, stores);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-4xl w-full p-5 space-y-4 my-auto max-h-[95vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Ticket Details, QR &amp; PDF</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <TicketPrintVoucher
          ticket={ticket}
          stores={stores}
          users={users}
          printedAt={printedAt}
          fallbackEmail={fallbackEmail}
          fallbackMobile={fallbackMobile}
        />

        {session && (
          <TicketTasksPanel
            ticket={ticket}
            session={session}
            stores={stores}
            onConfirmTask={onConfirmTask}
            onCancelTicket={onCancelTicket}
            onReopenTicket={onReopenTicket}
            compact
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            {ticket.status === 'cancelled' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold">
                <XCircle className="w-3.5 h-3.5" />
                Shipment Cancelled
              </span>
            ) : ticket.status === 'completed' || ticket.workflowStage === 'closed' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Delivery Completed{ticket.closedAt ? ` · ${formatTicketDateTime(ticket.closedAt)}` : ''}
              </span>
            ) : onAdvanceWorkflow && session?.role === 'admin' && ticket.status !== 'rejected' ? (() => {
              const { originFac, destFac } = getFacilitatingStores(ticket);
              const steps = getWorkflowSteps(Boolean(originFac), Boolean(destFac));
              const current = getEffectiveWorkflowStage(ticket);
              const idx = steps.findIndex((s) => s.id === current);
              const nextStep = idx >= 0 && idx < steps.length - 1 ? steps[idx + 1] : null;
              if (!nextStep) return null;
              return (
                <button
                  type="button"
                  onClick={() => onAdvanceWorkflow(ticket.id, nextStep.id)}
                  className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Admin Order Override: {nextStep.label}</span>
                </button>
              );
            })() : null}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-all"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownloadPdf}
              className="px-5 py-2.5 bg-[#1e40af] hover:bg-blue-800 disabled:bg-blue-400 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm"
            >
              {isDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>{isDownloading ? 'Generating PDF...' : 'Print / Download PDF'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
