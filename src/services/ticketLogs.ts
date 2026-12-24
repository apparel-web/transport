import { jsPDF } from 'jspdf';
import { MovementTicket, PortalUser, StoreItem, TicketLogEntry } from '../types';
import { getTicketFacStores } from './workflowTasks';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats an ISO timestamp date strictly as DD-MM-YYYY.
 */
export function formatLogDate(value?: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
}

/**
 * Formats an ISO timestamp time strictly as 12-hour format with AM/PM (hh:mm AM/PM).
 */
export function formatLogTime(value?: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  let hours = d.getHours();
  const minutes = pad2(d.getMinutes());
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${pad2(hours)}:${minutes} ${ampm}`;
}

/**
 * Combines DD-MM-YYYY and 12H AM/PM time.
 */
export function formatLogDateTime(value?: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${formatLogDate(value)} ${formatLogTime(value)}`;
}

/**
 * Formats elapsed milliseconds into a clear human-readable duration (e.g. "14m", "1h 25m", "2d 3h 10m").
 */
export function formatDurationDiff(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const totalMinutes = Math.floor(totalSeconds / 60);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0 || parts.length === 0) parts.push(`${minutes}m`);
  return parts.join(' ');
}

export interface ComputedTicketLogRow extends TicketLogEntry {
  index: number;
  dateStr: string;
  timeStr: string;
  diffMs: number | null;
  diffLabel: string;
  percentOfTotal: number;
  isBottleneck: boolean;
  severity: 'start' | 'fast' | 'normal' | 'warn' | 'slow';
}

export interface TicketLogRouteNode {
  label: string;
  name: string;
  tone: 'origin' | 'origin_fac' | 'dest_fac' | 'destination';
}

export interface TicketLogSummary {
  rows: ComputedTicketLogRow[];
  totalMs: number | null;
  totalLabel: string;
  avgStepMs: number | null;
  avgStepLabel: string;
  bottleneckRow: ComputedTicketLogRow | null;
  statusLabel: 'Completed' | 'Cancelled' | 'In Progress';
  routeNodes: TicketLogRouteNode[];
  isComplete: boolean;
}

/**
 * Builds the chronological step-by-step log for a ticket.
 * Uses persisted `ticket.stageLogs` when present, and backfills any missing milestones
 * from legacy fields (`createdAt`, `originHandover`, `taskConfirmations`, `destHandover`, `closedAt`).
 */
export function buildTicketLogSummary(ticket: MovementTicket): TicketLogSummary {
  const { originFac, destFac } = getTicketFacStores(ticket);
  const entries: TicketLogEntry[] = [];

  if (ticket.stageLogs && ticket.stageLogs.length > 0) {
    entries.push(...ticket.stageLogs);
  } else {
    // Reconstruct timeline from existing ticket fields for older tickets
    if (ticket.createdAt) {
      entries.push({
        id: 'legacy_raised',
        step: `Ticket Raised (${ticket.origin} → ${ticket.destination})`,
        actorName: ticket.createdBy || 'Origin Store',
        actorRole: 'Origin Store',
        actorEmployeeId: ticket.createdByEmployeeId,
        timestamp: ticket.createdAt,
        note: ticket.remarks || undefined,
      });
    }

    if (ticket.originHandover?.handedOverAt) {
      entries.push({
        id: 'legacy_origin_ho',
        step: `Received at Fac. Store (${originFac || 'Origin'})`,
        actorName: ticket.originHandover.fullName,
        actorRole: 'Fac. Store (Origin)',
        actorEmployeeId: ticket.originHandover.employeeId,
        timestamp: ticket.originHandover.handedOverAt,
      });
    }

    const tc = ticket.taskConfirmations || {};
    if (tc.originFacReceived?.confirmed && !ticket.originHandover) {
      entries.push({
        id: 'legacy_origin_fac_rec',
        step: `Received at Fac. Store (${originFac || 'Origin'})`,
        actorName: tc.originFacReceived.confirmedByName,
        actorRole: 'Fac. Store (Origin)',
        actorEmployeeId: tc.originFacReceived.confirmedByEmployeeId,
        timestamp: tc.originFacReceived.confirmedAt,
        note: tc.originFacReceived.note,
      });
    }
    if (tc.pickupStoreConfirmed?.confirmed) {
      entries.push({
        id: 'legacy_pickup_store',
        step: 'Goods Collected by Driver (Store Confirmed)',
        actorName: tc.pickupStoreConfirmed.confirmedByName,
        actorRole: originFac ? 'Fac. Store (Origin)' : 'Origin Store',
        actorEmployeeId: tc.pickupStoreConfirmed.confirmedByEmployeeId,
        timestamp: tc.pickupStoreConfirmed.confirmedAt,
        note: tc.pickupStoreConfirmed.note,
      });
    }
    if (tc.pickupDriverConfirmed?.confirmed) {
      entries.push({
        id: 'legacy_pickup_driver',
        step: 'Goods Received by Driver',
        actorName: tc.pickupDriverConfirmed.confirmedByName,
        actorRole: 'Driver',
        actorEmployeeId: tc.pickupDriverConfirmed.confirmedByEmployeeId,
        timestamp: tc.pickupDriverConfirmed.confirmedAt,
        note: tc.pickupDriverConfirmed.note,
      });
    }
    if (tc.driverDelivered?.confirmed) {
      entries.push({
        id: 'legacy_driver_deliv',
        step: `Goods Delivered to ${destFac || ticket.destination}`,
        actorName: tc.driverDelivered.confirmedByName,
        actorRole: 'Driver',
        actorEmployeeId: tc.driverDelivered.confirmedByEmployeeId,
        timestamp: tc.driverDelivered.confirmedAt,
        note: tc.driverDelivered.note,
      });
    }
    if (ticket.destHandover?.handedOverAt) {
      entries.push({
        id: 'legacy_dest_ho',
        step: `Received at Fac. Store (${destFac || 'Dest.'})`,
        actorName: ticket.destHandover.fullName,
        actorRole: 'Fac. Store (Dest.)',
        actorEmployeeId: ticket.destHandover.employeeId,
        timestamp: ticket.destHandover.handedOverAt,
      });
    }
    if (tc.destFacReceived?.confirmed && !ticket.destHandover) {
      entries.push({
        id: 'legacy_dest_fac_rec',
        step: `Received at Fac. Store (${destFac || 'Dest.'})`,
        actorName: tc.destFacReceived.confirmedByName,
        actorRole: 'Fac. Store (Dest.)',
        actorEmployeeId: tc.destFacReceived.confirmedByEmployeeId,
        timestamp: tc.destFacReceived.confirmedAt,
        note: tc.destFacReceived.note,
      });
    }
    if (tc.destFacDeliveredToFinal?.confirmed) {
      entries.push({
        id: 'legacy_dest_fac_deliv',
        step: `Delivered to Final Destination (${ticket.destination})`,
        actorName: tc.destFacDeliveredToFinal.confirmedByName,
        actorRole: 'Fac. Store (Dest.)',
        actorEmployeeId: tc.destFacDeliveredToFinal.confirmedByEmployeeId,
        timestamp: tc.destFacDeliveredToFinal.confirmedAt,
        note: tc.destFacDeliveredToFinal.note,
      });
    }
    if (tc.destFinalReceived?.confirmed) {
      entries.push({
        id: 'legacy_dest_final',
        step: 'Goods Received (Final POD)',
        actorName: tc.destFinalReceived.confirmedByName,
        actorRole: 'Final Destination',
        actorEmployeeId: tc.destFinalReceived.confirmedByEmployeeId,
        timestamp: tc.destFinalReceived.confirmedAt,
        note: tc.destFinalReceived.note,
      });
    }
    if (ticket.closedAt && !tc.destFinalReceived?.confirmed) {
      entries.push({
        id: 'legacy_closed',
        step: 'Delivery Completed (Ticket Closed)',
        actorName: ticket.destination || 'Final Destination',
        actorRole: 'Final Destination',
        timestamp: ticket.closedAt,
      });
    }
  }

  // Always ensure Ticket Raised is present at the start
  const hasRaised = entries.some((e) => e.step.toLowerCase().includes('ticket raised'));
  if (!hasRaised && ticket.createdAt) {
    entries.unshift({
      id: 'auto_raised',
      step: `Ticket Raised (${ticket.origin} → ${ticket.destination})`,
      actorName: ticket.createdBy || 'Origin Store',
      actorRole: 'Origin Store',
      actorEmployeeId: ticket.createdByEmployeeId,
      timestamp: ticket.createdAt,
    });
  }

  // Sort chronologically
  const sorted = [...entries].sort((a, b) => {
    const ta = new Date(a.timestamp).getTime();
    const tb = new Date(b.timestamp).getTime();
    if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
    return ta - tb;
  });

  const rawRows: ComputedTicketLogRow[] = sorted.map((entry, idx) => {
    const currMs = new Date(entry.timestamp).getTime();
    let diffMs: number | null = null;
    let diffLabel = 'Start';
    let severity: ComputedTicketLogRow['severity'] = 'start';

    if (idx > 0) {
      const prevMs = new Date(sorted[idx - 1].timestamp).getTime();
      if (!Number.isNaN(currMs) && !Number.isNaN(prevMs)) {
        diffMs = Math.max(0, currMs - prevMs);
        diffLabel = formatDurationDiff(diffMs);
        const mins = diffMs / 60000;
        if (mins <= 30) severity = 'fast';
        else if (mins <= 120) severity = 'normal';
        else if (mins <= 240) severity = 'warn';
        else severity = 'slow';
      } else {
        diffLabel = '—';
      }
    }

    return {
      ...entry,
      index: idx + 1,
      dateStr: formatLogDate(entry.timestamp),
      timeStr: formatLogTime(entry.timestamp),
      diffMs,
      diffLabel,
      percentOfTotal: 0,
      isBottleneck: false,
      severity,
    };
  });

  const isComplete = ticket.status === 'completed' || ticket.workflowStage === 'closed';
  const statusLabel: TicketLogSummary['statusLabel'] =
    ticket.status === 'cancelled' ? 'Cancelled' : isComplete ? 'Completed' : 'In Progress';

  let totalMs: number | null = null;
  if (rawRows.length >= 2) {
    const firstMs = new Date(rawRows[0].timestamp).getTime();
    const lastMs = new Date(rawRows[rawRows.length - 1].timestamp).getTime();
    if (!Number.isNaN(firstMs) && !Number.isNaN(lastMs)) {
      totalMs = Math.max(0, lastMs - firstMs);
    }
  } else if (rawRows.length === 1 && !isComplete && ticket.status !== 'cancelled') {
    const firstMs = new Date(rawRows[0].timestamp).getTime();
    if (!Number.isNaN(firstMs)) {
      totalMs = Math.max(0, Date.now() - firstMs);
    }
  }

  const timedRows = rawRows.filter((r) => typeof r.diffMs === 'number' && r.diffMs > 0);
  const maxDiffMs = timedRows.reduce((max, r) => Math.max(max, r.diffMs || 0), 0);
  const sumDiffMs = rawRows.reduce((sum, r) => sum + (r.diffMs ?? 0), 0);
  const diffCount = rawRows.filter((r) => r.diffMs !== null).length;
  const avgStepMs = diffCount > 0 ? Math.round(sumDiffMs / diffCount) : null;

  let bottleneckRow: ComputedTicketLogRow | null = null;
  const rows: ComputedTicketLogRow[] = rawRows.map((row) => {
    const pct =
      totalMs && totalMs > 0 && row.diffMs !== null
        ? Math.min(100, Math.round((row.diffMs / totalMs) * 100))
        : 0;
    const isBottleneck =
      maxDiffMs > 0 && row.diffMs === maxDiffMs && bottleneckRow === null;
    const enriched: ComputedTicketLogRow = {
      ...row,
      percentOfTotal: pct,
      isBottleneck,
    };
    if (isBottleneck) bottleneckRow = enriched;
    return enriched;
  });

  const routeNodes: TicketLogRouteNode[] = [
    { label: 'ORIGIN', name: ticket.origin, tone: 'origin' },
  ];
  if (originFac) {
    routeNodes.push({ label: 'FAC. ORIGIN', name: originFac, tone: 'origin_fac' });
  }
  if (destFac) {
    routeNodes.push({ label: 'FAC. DEST.', name: destFac, tone: 'dest_fac' });
  }
  routeNodes.push({ label: 'DESTINATION', name: ticket.destination, tone: 'destination' });

  return {
    rows,
    totalMs,
    totalLabel: totalMs !== null ? formatDurationDiff(totalMs) : '—',
    avgStepMs,
    avgStepLabel: avgStepMs !== null ? formatDurationDiff(avgStepMs) : '—',
    bottleneckRow,
    statusLabel,
    routeNodes,
    isComplete,
  };
}

function getSeverityRgb(severity: ComputedTicketLogRow['severity']): {
  fill: [number, number, number];
  soft: [number, number, number];
  border: [number, number, number];
  text: [number, number, number];
} {
  switch (severity) {
    case 'fast':
      return {
        fill: [16, 185, 129],
        soft: [236, 253, 245],
        border: [167, 243, 208],
        text: [4, 120, 87],
      };
    case 'normal':
      return {
        fill: [59, 130, 246],
        soft: [239, 246, 255],
        border: [191, 219, 254],
        text: [29, 78, 216],
      };
    case 'warn':
      return {
        fill: [245, 158, 11],
        soft: [255, 251, 235],
        border: [253, 230, 138],
        text: [180, 83, 9],
      };
    case 'slow':
      return {
        fill: [244, 63, 94],
        soft: [255, 241, 242],
        border: [254, 205, 211],
        text: [190, 18, 60],
      };
    default:
      return {
        fill: [71, 85, 105],
        soft: [241, 245, 249],
        border: [203, 213, 225],
        text: [71, 85, 105],
      };
  }
}

function truncatePdfText(text: string, maxLen: number): string {
  const clean = text.replace(/→/g, '->').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 2)}..` : clean;
}

/**
 * Generates and downloads an infographic landscape A4 PDF Movement Step Logs & Time Report
 * featuring KPI cards, connected route graphic, stacked time breakdown bar, and vertical timeline list.
 */
export function downloadTicketLogsPdf(
  ticket: MovementTicket,
  _stores?: StoreItem[],
  _users?: PortalUser[]
): void {
  const summary = buildTicketLogSummary(ticket);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  const printedAt = formatLogDateTime(new Date().toISOString());

  // 1. Header Banner
  doc.setFillColor(12, 35, 64); // #0c2340
  doc.rect(0, 0, pageWidth, 25, 'F');
  doc.setFillColor(217, 119, 6); // amber-600
  doc.rect(0, 25, pageWidth, 1.6, 'F');

  doc.setTextColor(251, 191, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('LOGISTICS MOVEMENT PORTAL  |  INFOGRAPHIC AUDIT REPORT', margin, 8.5);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14.5);
  doc.text('MOVEMENT STEP LOGS & TIME BREAKDOWN', margin, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Cartons: ${ticket.cartons}   |   Driver: ${ticket.assignedDriver || 'Pending'}   |   Raised By: ${ticket.createdBy || '—'}`,
    margin,
    21.8
  );

  // Right side: Ticket No & Status Pill
  doc.setTextColor(203, 213, 225);
  doc.setFontSize(7);
  doc.text('TICKET NUMBER', pageWidth - margin, 8, { align: 'right' });
  doc.setTextColor(255, 255, 255);
  doc.setFont('courier', 'bold');
  doc.setFontSize(16.5);
  doc.text(ticket.ticketNumber, pageWidth - margin, 15.8, { align: 'right' });

  const pillColor: [number, number, number] =
    summary.statusLabel === 'Completed'
      ? [16, 185, 129]
      : summary.statusLabel === 'Cancelled'
        ? [244, 63, 94]
        : [59, 130, 246];
  doc.setFillColor(...pillColor);
  doc.roundedRect(pageWidth - margin - 26, 17.6, 26, 5.2, 2.2, 2.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.text(summary.statusLabel.toUpperCase(), pageWidth - margin - 13, 21.1, {
    align: 'center',
  });

  // 2. KPI Infographic Cards Strip (4 cards)
  let y = 31;
  const cardGap = 4;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const cardH = 18;

  const kpis: {
    label: string;
    value: string;
    sub: string;
    accent: [number, number, number];
  }[] = [
    {
      label: 'TOTAL TIME TAKEN',
      value: summary.totalLabel,
      sub: summary.isComplete ? 'Raised -> Completed' : 'Raised -> Latest Step',
      accent: [30, 64, 175],
    },
    {
      label: 'TOTAL STEPS LOGGED',
      value: `${summary.rows.length} Steps`,
      sub: `Driver: ${truncatePdfText(ticket.assignedDriver || 'Pending', 22)}`,
      accent: [15, 23, 42],
    },
    {
      label: 'LONGEST DELAY',
      value: summary.bottleneckRow ? summary.bottleneckRow.diffLabel : '—',
      sub: summary.bottleneckRow
        ? truncatePdfText(`Step ${summary.bottleneckRow.index}: ${summary.bottleneckRow.step}`, 30)
        : 'No delay recorded',
      accent: summary.bottleneckRow
        ? getSeverityRgb(summary.bottleneckRow.severity).fill
        : [100, 116, 139],
    },
    {
      label: 'AVERAGE PER STEP',
      value: summary.avgStepLabel,
      sub: `Printed: ${printedAt}`,
      accent: [16, 185, 129],
    },
  ];

  kpis.forEach((kpi, i) => {
    const x = margin + i * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cardW, cardH, 2.2, 2.2, 'FD');

    // Left accent stripe
    doc.setFillColor(...kpi.accent);
    doc.roundedRect(x, y, 2.2, cardH, 1, 1, 'F');

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.text(kpi.label, x + 5.5, y + 5.2);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(kpi.value, x + 5.5, y + 11.4);

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text(kpi.sub, x + 5.5, y + 15.6);
  });

  y += cardH + 4.5;

  // 3. Connected Route Graphic Strip
  const nodeCount = summary.routeNodes.length;
  const arrowGap = 9;
  const nodeW = (contentWidth - arrowGap * (nodeCount - 1)) / nodeCount;
  const nodeH = 11.5;

  summary.routeNodes.forEach((node, idx) => {
    const x = margin + idx * (nodeW + arrowGap);
    const tonePalette: Record<
      TicketLogRouteNode['tone'],
      { bg: [number, number, number]; border: [number, number, number]; label: [number, number, number] }
    > = {
      origin: { bg: [239, 246, 255], border: [147, 197, 253], label: [29, 78, 216] },
      origin_fac: { bg: [255, 251, 235], border: [252, 211, 77], label: [180, 83, 9] },
      dest_fac: { bg: [255, 247, 237], border: [253, 186, 116], label: [194, 65, 12] },
      destination: { bg: [236, 253, 245], border: [110, 231, 183], label: [4, 120, 87] },
    };
    const pal = tonePalette[node.tone];

    doc.setFillColor(...pal.bg);
    doc.setDrawColor(...pal.border);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, nodeW, nodeH, 2, 2, 'FD');

    doc.setTextColor(...pal.label);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.text(node.label, x + 3.5, y + 4.2);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(truncatePdfText(node.name, Math.floor(nodeW / 1.85)), x + 3.5, y + 8.8);

    if (idx < nodeCount - 1) {
      const ax1 = x + nodeW + 1.5;
      const ax2 = x + nodeW + arrowGap - 1.5;
      const ay = y + nodeH / 2;
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.45);
      doc.line(ax1, ay, ax2, ay);
      doc.line(ax2 - 1.8, ay - 1.5, ax2, ay);
      doc.line(ax2 - 1.8, ay + 1.5, ax2, ay);
    }
  });

  y += nodeH + 5;

  // 4. Stacked Horizontal Time Distribution Infographic Bar
  if (summary.totalMs && summary.totalMs > 0) {
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text('STEP TIME BREAKDOWN', margin, y + 2.5);

    // Legend on right
    const legends: { label: string; color: [number, number, number] }[] = [
      { label: '<= 30m', color: [16, 185, 129] },
      { label: '<= 2h', color: [59, 130, 246] },
      { label: '2-4h', color: [245, 158, 11] },
      { label: '> 4h', color: [244, 63, 94] },
    ];
    let lx = pageWidth - margin;
    [...legends].reverse().forEach((leg) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      doc.setTextColor(100, 116, 139);
      const tw = doc.getTextWidth(leg.label);
      lx -= tw;
      doc.text(leg.label, lx, y + 2.5);
      lx -= 3.5;
      doc.setFillColor(...leg.color);
      doc.circle(lx + 1, y + 1.7, 1.2, 'F');
      lx -= 4.5;
    });

    y += 4.2;
    const barH = 6.2;
    doc.setFillColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, barH, 1.6, 1.6, 'F');

    let bx = margin;
    const timed = summary.rows.filter((r) => (r.diffMs || 0) > 0);
    timed.forEach((row, i) => {
      const ratio = (row.diffMs || 0) / (summary.totalMs || 1);
      const segW = Math.max(2, i === timed.length - 1 ? margin + contentWidth - bx : ratio * contentWidth);
      if (segW <= 0) return;
      const rgb = getSeverityRgb(row.severity).fill;
      doc.setFillColor(...rgb);
      doc.rect(bx, y, Math.min(segW, margin + contentWidth - bx), barH, 'F');
      if (segW >= 16) {
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6);
        doc.text(`#${row.index} ${row.diffLabel}`, bx + segW / 2, y + 4.2, { align: 'center' });
      }
      bx += segW;
    });

    y += barH + 5.5;
  }

  // 5. Vertical Connected Infographic Timeline List View
  const drawSectionLabel = () => {
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('STEP-BY-STEP TIMELINE', margin, y + 3);
    y += 5.5;
  };

  drawSectionLabel();

  const railX = margin + 5.5;
  const cardX = margin + 13;
  const cardWidth = contentWidth - 13;
  const diffColX = pageWidth - margin - 46;
  const dateColX = diffColX - 42;

  summary.rows.forEach((row, idx) => {
    const rgb = getSeverityRgb(row.severity);
    const stepText = row.step.replace(/→/g, '->');
    const stepLines = doc.splitTextToSize(stepText, dateColX - cardX - 8);
    const noteLines = row.note ? doc.splitTextToSize(`Note: ${row.note}`, dateColX - cardX - 8) : [];
    const totalLines = stepLines.length + 1 + noteLines.length;
    const itemH = Math.max(15, totalLines * 3.8 + 5.5);

    if (y + itemH > pageHeight - 16) {
      doc.addPage();
      y = 14;
      drawSectionLabel();
    }

    // Vertical connecting rail line to next node
    if (idx < summary.rows.length - 1) {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.6);
      doc.line(railX, y + 7.5, railX, y + itemH + 6);
    }

    // Numbered circular timeline node
    doc.setFillColor(...rgb.fill);
    doc.circle(railX, y + itemH / 2, 3.6, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text(String(row.index), railX, y + itemH / 2 + 1.1, { align: 'center' });

    // Rounded timeline list card
    doc.setFillColor(row.isBottleneck ? 255 : 255, row.isBottleneck ? 251 : 255, row.isBottleneck ? 245 : 255);
    doc.setDrawColor(...(row.isBottleneck ? rgb.border : ([226, 232, 240] as [number, number, number])));
    doc.setLineWidth(row.isBottleneck ? 0.5 : 0.3);
    doc.roundedRect(cardX, y, cardWidth, itemH, 2, 2, 'FD');

    // Left tiny colored bar
    doc.setFillColor(...rgb.fill);
    doc.roundedRect(cardX, y, 1.5, itemH, 0.8, 0.8, 'F');

    // Step Title
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(stepLines, cardX + 4.5, y + 5.2);

    // Actor Role & Name
    const actorLine = `${row.actorRole}${row.actorName ? ` · ${row.actorName}` : ''}${
      row.actorEmployeeId ? ` (${row.actorEmployeeId})` : ''
    }`;
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(truncatePdfText(actorLine, 70), cardX + 4.5, y + 5.2 + stepLines.length * 3.8);

    // Optional Note
    if (noteLines.length > 0) {
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(6.6);
      doc.text(noteLines, cardX + 4.5, y + 5.2 + (stepLines.length + 1) * 3.6);
    }

    // Date & Time (DD-MM-YYYY / 12H AM/PM)
    doc.setTextColor(100, 116, 139);
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.6);
    doc.text(row.dateStr, dateColX + 18, y + 5.8, { align: 'center' });
    doc.setTextColor(30, 64, 175);
    doc.setFontSize(8.2);
    doc.text(row.timeStr, dateColX + 18, y + 10.6, { align: 'center' });

    // Time Diff Pill + Proportional Mini Bar
    const pillX = diffColX + 3;
    const pillW = 40;
    doc.setFillColor(...rgb.soft);
    doc.setDrawColor(...rgb.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(pillX, y + 3.2, pillW, 5.8, 1.5, 1.5, 'FD');

    doc.setTextColor(...rgb.text);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const diffCaption = row.isBottleneck ? `${row.diffLabel} (MAX)` : row.diffLabel;
    doc.text(diffCaption, pillX + pillW / 2, y + 7.2, { align: 'center' });

    // Mini proportional bar underneath pill
    const miniY = y + 10.6;
    doc.setFillColor(226, 232, 240);
    doc.roundedRect(pillX, miniY, pillW, 2, 0.8, 0.8, 'F');
    if (row.percentOfTotal > 0) {
      const fillW = Math.max(2.2, (pillW * row.percentOfTotal) / 100);
      doc.setFillColor(...rgb.fill);
      doc.roundedRect(pillX, miniY, fillW, 2, 0.8, 0.8, 'F');
    }

    y += itemH + 3.2;
  });

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(
      `Logistics Movement Portal  |  ${ticket.ticketNumber} Infographic Logs Report  |  Printed: ${printedAt}  |  Page ${p}/${pageCount}`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' }
    );
  }

  doc.save(`${ticket.ticketNumber}_Logs.pdf`);
}
