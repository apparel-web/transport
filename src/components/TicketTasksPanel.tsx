import React, { useState } from 'react';
import { MovementTicket, TicketTaskKey, UserSession, StoreItem } from '../types';
import {
  getTicketWorkflowTasks,
  canSessionCancelTicket,
  canSessionReopenTicket,
} from '../services/workflowTasks';
import { formatTicketDateTime } from './MovementInfographic';
import {
  CheckCircle2,
  Clock,
  Lock,
  MessageSquare,
  Check,
  ClipboardCheck,
  Ban,
  RotateCcw,
} from 'lucide-react';

interface TicketTasksPanelProps {
  ticket: MovementTicket;
  session: UserSession;
  stores?: StoreItem[];
  onConfirmTask?: (ticketId: string, taskKey: TicketTaskKey, note: string) => void;
  onCancelTicket?: (ticketId: string, reason: string) => void;
  onReopenTicket?: (ticketId: string) => void;
  compact?: boolean;
}

export const TicketTasksPanel: React.FC<TicketTasksPanelProps> = ({
  ticket,
  session,
  stores,
  onConfirmTask,
  onCancelTicket,
  onReopenTicket,
  compact = false,
}) => {
  const [notes, setNotes] = useState<Partial<Record<TicketTaskKey, string>>>({});
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const tasks = getTicketWorkflowTasks(ticket, session, stores);

  const canCancel = Boolean(onCancelTicket && canSessionCancelTicket(session, ticket, stores));
  const canReopen = Boolean(onReopenTicket && canSessionReopenTicket(session, ticket, stores));
  const isCancelled = ticket.status === 'cancelled';

  // Group tasks cleanly while preserving exact order
  const groups: { name: string; items: typeof tasks }[] = [];
  tasks.forEach((task) => {
    const existing = groups.find((g) => g.name === task.group);
    if (existing) {
      existing.items.push(task);
    } else {
      groups.push({ name: task.group, items: [task] });
    }
  });

  return (
    <div className={`bg-white border border-slate-200 rounded-2xl ${compact ? 'p-3.5' : 'p-4'} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 text-[#1e40af]" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Task Checklist &amp; Confirmations
          </h4>
        </div>
        <span className="text-[10px] font-semibold text-slate-500">
          Only the assigned owner can confirm each task
        </span>
      </div>

      {isCancelled && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-start gap-2 text-xs text-rose-900 min-w-0">
            <Ban className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <p className="font-bold">Shipment Cancelled — All actions locked</p>
              <p className="text-[11px] text-rose-700">
                By {ticket.cancelledBy || 'Origin Store'}
                {ticket.cancelledAt ? ` · ${formatTicketDateTime(ticket.cancelledAt)}` : ''}
                {ticket.cancelReason ? ` · Reason: ${ticket.cancelReason}` : ''}
              </p>
            </div>
          </div>

          {canReopen && onReopenTicket && (
            <button
              type="button"
              onClick={() => onReopenTicket(ticket.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors shadow-xs cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Re-Open Ticket</span>
            </button>
          )}
        </div>
      )}

      <div className="space-y-3">
        {groups.map((group) => (
          <div key={group.name} className="space-y-2">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
              {group.name}
            </p>
            <div
              className={`grid grid-cols-1 gap-2.5 ${
                group.items.length > 1 ? 'md:grid-cols-2' : ''
              }`}
            >
              {group.items.map((task) => {
                const taskKey = task.key !== 'assign_driver' ? task.key : null;
                const noteVal = taskKey ? notes[taskKey] || '' : '';
                const showActionForm = Boolean(onConfirmTask && taskKey && task.canAct);

                return (
                  <div
                    key={task.key}
                    className={`rounded-xl border p-3 space-y-2 transition-all ${
                      task.isCompleted
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : showActionForm
                          ? 'bg-blue-50/60 border-blue-300 shadow-xs'
                          : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 leading-snug">
                          {task.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                          <span className="font-semibold text-slate-600">{task.ownerRole}:</span>{' '}
                          {task.ownerLabel}
                        </p>
                      </div>

                      {task.isCompleted ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-full text-[10px] font-bold shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          Done
                        </span>
                      ) : showActionForm ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#1e40af] text-white rounded-full text-[10px] font-bold shrink-0">
                          <Clock className="w-3 h-3" />
                          Your Task
                        </span>
                      ) : task.isUnlocked ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-full text-[10px] font-bold shrink-0">
                          <Lock className="w-3 h-3" />
                          Pending
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-500 border border-slate-200 rounded-full text-[10px] font-semibold shrink-0">
                          <Lock className="w-3 h-3" />
                          {isCancelled ? 'Locked' : 'Waiting'}
                        </span>
                      )}
                    </div>

                    {task.isCompleted && task.confirmation && (
                      <div className="text-[11px] text-emerald-900 space-y-1 pt-1 border-t border-emerald-200/70">
                        <p>
                          <strong>Confirmed by:</strong> {task.confirmation.confirmedByName}
                          {task.confirmation.confirmedByEmployeeId
                            ? ` (${task.confirmation.confirmedByEmployeeId})`
                            : ''}
                          {' · '}
                          <span className="text-emerald-700">
                            {formatTicketDateTime(task.confirmation.confirmedAt)}
                          </span>
                        </p>
                        {task.confirmation.note && (
                          <p className="inline-flex items-start gap-1 text-slate-700 bg-white/80 border border-emerald-200 rounded-lg px-2 py-1 w-full">
                            <MessageSquare className="w-3 h-3 text-emerald-600 shrink-0 mt-0.5" />
                            <span className="break-words">{task.confirmation.note}</span>
                          </p>
                        )}
                      </div>
                    )}

                    {showActionForm && taskKey && onConfirmTask && (
                      <div className="space-y-2 pt-1.5 border-t border-blue-200/70">
                        <input
                          type="text"
                          value={noteVal}
                          onChange={(e) =>
                            setNotes((prev) => ({ ...prev, [taskKey]: e.target.value }))
                          }
                          placeholder={task.notePlaceholder}
                          className="w-full px-2.5 py-1.5 bg-white border border-blue-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onConfirmTask(ticket.id, taskKey, noteVal.trim());
                            setNotes((prev) => ({ ...prev, [taskKey]: '' }));
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#1e40af] hover:bg-blue-800 text-white rounded-lg text-xs font-semibold transition-colors shadow-xs cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{task.actionLabel}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Origin Store Cancel Shipment Control */}
      {canCancel && onCancelTicket && (
        <div className="pt-2 border-t border-slate-100">
          {!showCancelForm ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowCancelForm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Cancel Shipment</span>
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-rose-50/80 border border-rose-200 p-3 space-y-2">
              <p className="text-[11px] font-bold text-rose-900">
                Cancel Shipment — Notification will be sent to all parties and logged.
              </p>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Optional cancellation reason..."
                className="w-full px-2.5 py-1.5 bg-white border border-rose-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-rose-500"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCancelForm(false);
                    setCancelReason('');
                  }}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  Keep Ticket
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCancelTicket(ticket.id, cancelReason.trim());
                    setShowCancelForm(false);
                    setCancelReason('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Confirm Cancel</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
