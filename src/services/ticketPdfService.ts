import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { MovementTicket, StoreItem } from '../types';
import {
  formatTicketDateTime,
  resolveStoreContact,
  getFacilitatingStores,
} from '../components/MovementInfographic';

export function buildQrPayloadForPdf(ticket: MovementTicket): string {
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

/**
 * Generates and immediately downloads an A4 PDF Movement Ticket Voucher
 * showing 2 stages (Origin -> Destination) or 3 stages when Facilitating Store is enabled.
 */
export async function downloadTicketPdf(
  ticket: MovementTicket,
  fallbackEmail?: string,
  fallbackMobile?: string,
  stores?: StoreItem[]
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const { originFac, destFac } = getFacilitatingStores(ticket);

  const printedAt = formatTicketDateTime(new Date().toISOString());
  const raisedAt = formatTicketDateTime(ticket.createdAt);

  const originLive = resolveStoreContact(ticket.origin, stores);
  const originFacLive = originFac ? resolveStoreContact(originFac, stores) : { mobile: '', email: '' };
  const destFacLive = destFac ? resolveStoreContact(destFac, stores) : { mobile: '', email: '' };
  const destLive = resolveStoreContact(ticket.destination, stores);

  const originMobile =
    originLive.mobile || ticket.originContactMobile || ticket.contactMobile || fallbackMobile || '—';
  const originEmail =
    originLive.email || ticket.originContactEmail || ticket.contactEmail || fallbackEmail || '—';
  const originFacMobile =
    originFacLive.mobile || ticket.originFacilitatingContactMobile || ticket.storeContactMobile || '—';
  const originFacEmail =
    originFacLive.email || ticket.originFacilitatingContactEmail || ticket.storeContactEmail || '—';
  const destFacMobile = destFacLive.mobile || ticket.destFacilitatingContactMobile || '—';
  const destFacEmail = destFacLive.email || ticket.destFacilitatingContactEmail || '—';
  const destMobile = destLive.mobile || ticket.destinationContactMobile || '—';
  const destEmail = destLive.email || ticket.destinationContactEmail || '—';

  const qrDataUrl = await QRCode.toDataURL(buildQrPayloadForPdf(ticket), {
    width: 480,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0c2340', light: '#ffffff' },
  });

  // 1. Top Navy Banner
  doc.setFillColor(12, 35, 64); // #0c2340
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(217, 119, 6); // amber-600
  doc.rect(0, 34, pageWidth, 2.2, 'F');

  doc.setTextColor(251, 191, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('LOGISTICS MOVEMENT PORTAL', margin, 12);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text('SHIPMENT MOVEMENT TICKET', margin, 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`Raised: ${raisedAt}`, margin, 28);

  doc.setTextColor(203, 213, 225);
  doc.setFontSize(7.5);
  doc.text('TICKET NUMBER', pageWidth - margin, 11, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFont('courier', 'bold');
  doc.setFontSize(20);
  doc.text(ticket.ticketNumber, pageWidth - margin, 20, { align: 'right' });

  doc.setFillColor(245, 158, 11);
  doc.roundedRect(pageWidth - margin - 34, 23, 34, 6.5, 2, 2, 'F');
  doc.setTextColor(12, 35, 64);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(ticket.status.replace('_', ' ').toUpperCase(), pageWidth - margin - 17, 27.5, {
    align: 'center',
  });

  let y = 46;

  // 2. Connected Route Flow (2 stages or 3 stages if Facilitating Store enabled)
  doc.setTextColor(12, 35, 64);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('SHIPMENT ROUTE & STORE CONTACTS', margin, y);
  y += 4;

  const rawNodes = [
    {
      label: 'ORIGIN STORE',
      storeName: ticket.origin || '—',
      mobile: originMobile,
      email: originEmail,
      personLine: ticket.originEmployee
        ? `${ticket.originEmployee.fullName} (${ticket.originEmployee.employeeId})`
        : '',
      personSub: ticket.originEmployee
        ? `${ticket.originEmployee.designation}${ticket.originEmployee.mobile ? ` | ${ticket.originEmployee.mobile}` : ''}`
        : '',
      fill: [239, 246, 255] as [number, number, number],
      border: [147, 197, 253] as [number, number, number],
      titleColor: [29, 78, 216] as [number, number, number],
    },
    ...(originFac
      ? [
          {
            label: 'FACILITATING (ORIGIN)',
            storeName: originFac,
            mobile: originFacMobile,
            email: originFacEmail,
            personLine: ticket.originHandover
              ? `HO: ${ticket.originHandover.fullName} (${ticket.originHandover.employeeId})`
              : '',
            personSub: ticket.originHandover
              ? `${ticket.originHandover.designation}${ticket.originHandover.mobile ? ` | ${ticket.originHandover.mobile}` : ''}`
              : '',
            fill: [255, 251, 235] as [number, number, number],
            border: [252, 211, 77] as [number, number, number],
            titleColor: [180, 83, 9] as [number, number, number],
          },
        ]
      : []),
    ...(destFac
      ? [
          {
            label: 'FACILITATING (DEST.)',
            storeName: destFac,
            mobile: destFacMobile,
            email: destFacEmail,
            personLine: ticket.destHandover
              ? `HO: ${ticket.destHandover.fullName} (${ticket.destHandover.employeeId})`
              : '',
            personSub: ticket.destHandover
              ? `${ticket.destHandover.designation}${ticket.destHandover.mobile ? ` | ${ticket.destHandover.mobile}` : ''}`
              : '',
            fill: [255, 247, 237] as [number, number, number],
            border: [253, 186, 116] as [number, number, number],
            titleColor: [194, 65, 12] as [number, number, number],
          },
        ]
      : []),
    {
      label: 'FINAL DESTINATION',
      storeName: ticket.destination || '—',
      mobile: destMobile,
      email: destEmail,
      personLine: ticket.destinationEmployee
        ? `${ticket.destinationEmployee.fullName} (${ticket.destinationEmployee.employeeId})`
        : '',
      personSub: ticket.destinationEmployee
        ? `${ticket.destinationEmployee.designation}${ticket.destinationEmployee.mobile ? ` | ${ticket.destinationEmployee.mobile}` : ''}`
        : '',
      fill: [236, 253, 245] as [number, number, number],
      border: [110, 231, 183] as [number, number, number],
      titleColor: [4, 120, 87] as [number, number, number],
    },
  ];
  const nodes = rawNodes.map((n, i) => ({ ...n, title: `${i + 1}. ${n.label}` }));

  const arrowGap = nodes.length === 4 ? 6 : 9;
  const colW = (contentWidth - arrowGap * (nodes.length - 1)) / nodes.length;

  let maxH = 38;
  const measured = nodes.map((n) => {
    const nameLines = doc.splitTextToSize(n.storeName, colW - 7);
    const emailLines = doc.splitTextToSize(n.email, colW - 7);
    const personLines = n.personLine ? doc.splitTextToSize(n.personLine, colW - 7) : [];
    const personSubLines = n.personSub ? doc.splitTextToSize(n.personSub, colW - 7) : [];
    const personExtra = personLines.length > 0 ? 3 + personLines.length * 3.3 + personSubLines.length * 3 : 0;
    const h = 23 + nameLines.length * 4 + emailLines.length * 3.5 + personExtra;
    if (h > maxH) maxH = h;
    return { ...n, nameLines, emailLines, personLines, personSubLines };
  });

  measured.forEach((n, idx) => {
    const x = margin + idx * (colW + arrowGap);
    doc.setFillColor(...n.fill);
    doc.setDrawColor(...n.border);
    doc.setLineWidth(0.4);
    doc.roundedRect(x, y, colW, maxH, 2.5, 2.5, 'FD');

    let cy = y + 6;
    doc.setTextColor(...n.titleColor);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.text(n.title, x + 3.5, cy);
    cy += 4.5;

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.text(n.nameLines, x + 3.5, cy);
    cy += n.nameLines.length * 4 + 2;

    doc.setDrawColor(203, 213, 225);
    doc.line(x + 3.5, cy, x + colW - 3.5, cy);
    cy += 4;

    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.text(`Mob: ${n.mobile}`, x + 3.5, cy);
    cy += 4;

    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.text(n.emailLines, x + 3.5, cy);
    cy += n.emailLines.length * 3.4;

    if (n.personLines.length > 0) {
      cy += 1.5;
      doc.setDrawColor(203, 213, 225);
      doc.line(x + 3.5, cy, x + colW - 3.5, cy);
      cy += 3.2;
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.text(n.personLines, x + 3.5, cy);
      cy += n.personLines.length * 3.2;
      if (n.personSubLines.length > 0) {
        doc.setTextColor(71, 85, 105);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.2);
        doc.text(n.personSubLines, x + 3.5, cy);
      }
    }

    // Connector arrow between cards
    if (idx < measured.length - 1) {
      const ax1 = x + colW + 1.5;
      const ax2 = x + colW + arrowGap - 1.5;
      const ay = y + maxH / 2;
      doc.setDrawColor(30, 64, 175);
      doc.setLineWidth(0.7);
      doc.line(ax1, ay, ax2, ay);
      doc.setFillColor(30, 64, 175);
      doc.triangle(ax2, ay, ax2 - 2.2, ay - 1.6, ax2 - 2.2, ay + 1.6, 'F');
    }
  });

  y += maxH + 9;

  // 3. Shipment Check & Summary + QR Code (side-by-side)
  const qrSize = 42;
  const qrBoxW = qrSize + 8;
  const summaryW = contentWidth - qrBoxW - 6;
  const summaryH = Math.max(qrSize + 14, ticket.remarks ? 56 : 48);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, summaryW, summaryH, 2.5, 2.5, 'FD');

  doc.setTextColor(12, 35, 64);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('SHIPMENT CHECK & DETAILS', margin + 5, y + 7.5);

  doc.setDrawColor(226, 232, 240);
  doc.line(margin + 5, y + 10, margin + summaryW - 5, y + 10);

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(`Total Cartons:  ${ticket.cartons}`, margin + 5, y + 17);
  doc.text(`Properly Packed:  ${ticket.properlyPacked ? 'YES' : 'NO'}`, margin + 5, y + 24);
  doc.text(`Properly Marked:  ${ticket.properlyMarked ? 'YES' : 'NO'}`, margin + 55, y + 24);

  doc.text(`Assigned Driver:  ${ticket.assignedDriver || 'Pending Assignment'}`, margin + 5, y + 32);
  const creatorParts = [
    ticket.createdBy + (ticket.createdByEmployeeId ? ` (${ticket.createdByEmployeeId})` : ''),
    ticket.createdByDesignation || '',
    ticket.createdByMobile || '',
  ].filter(Boolean);
  const creatorLines = doc.splitTextToSize(`Created By:  ${creatorParts.join(' | ')}`, summaryW - 10);
  doc.text(creatorLines.slice(0, 1), margin + 5, y + 39);

  if (ticket.remarks) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('REMARKS:', margin + 5, y + 46);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    const remLines = doc.splitTextToSize(ticket.remarks, summaryW - 26);
    doc.text(remLines.slice(0, 2), margin + 23, y + 46);
  }

  // QR Card on Right
  const qrBoxX = margin + summaryW + 6;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(qrBoxX, y, qrBoxW, summaryH, 2.5, 2.5, 'FD');

  const qrTop = y + (summaryH - qrSize - 8) / 2;
  doc.addImage(qrDataUrl, 'PNG', qrBoxX + 4, qrTop, qrSize, qrSize);
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.text('SCAN SHIPMENT QR', qrBoxX + qrBoxW / 2, qrTop + qrSize + 4.5, { align: 'center' });
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.text(ticket.ticketNumber, qrBoxX + qrBoxW / 2, qrTop + qrSize + 8.5, { align: 'center' });

  y += summaryH + 8;

  // 4. Timestamps Strip
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(margin, y, contentWidth, 12, 2, 2, 'FD');
  doc.setTextColor(30, 58, 138);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`Ticket Raised Date & Time: ${raisedAt}`, margin + 4, y + 7.5);
  doc.text(`Print Date & Time: ${printedAt}`, pageWidth - margin - 4, y + 7.5, { align: 'right' });

  y += 32;

  // 5. Signature Lines
  const sigW = (contentWidth - 16) / 3;
  const sigLabels = ['ORIGIN HANDOVER SIGN', 'DRIVER SIGNATURE', 'DESTINATION RECEIVER SIGN'];
  sigLabels.forEach((label, idx) => {
    const sx = margin + idx * (sigW + 8);
    doc.setDrawColor(100, 116, 139);
    doc.line(sx, y, sx + sigW, y);
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text(label, sx + sigW / 2, y + 4.5, { align: 'center' });
  });

  // Footer
  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(
    `Generated by Logistics Movement Portal • ${ticket.ticketNumber} • ${printedAt}`,
    pageWidth / 2,
    doc.internal.pageSize.getHeight() - 8,
    { align: 'center' }
  );

  doc.save(`${ticket.ticketNumber}.pdf`);
}
