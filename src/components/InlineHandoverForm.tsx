import React, { useMemo } from 'react';
import { HandoverDetails, PortalUser } from '../types';
import {
  IdCard,
  UserCheck,
  Briefcase,
  Phone,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export function normalizeEmpId(val: string): string {
  return val.trim().toLowerCase().replace(/^0+(?=\d)/, '');
}

export function findUserByEmpId(rawVal: string, users: PortalUser[]): PortalUser | undefined {
  const clean = rawVal.trim().toLowerCase();
  if (!clean) return undefined;
  const exact = users.find((u) => u.employeeId.trim().toLowerCase() === clean);
  if (exact) return exact;
  const stripped = normalizeEmpId(rawVal);
  return users.find((u) => normalizeEmpId(u.employeeId) === stripped);
}

interface InlineHandoverFormProps {
  value: HandoverDetails;
  users: PortalUser[];
  onChange: (next: HandoverDetails) => void;
  showActions?: boolean;
  onSave?: () => void;
  onCancel?: () => void;
  saveLabel?: string;
}

/**
 * Inline Employee ID / Number handover fields rendered directly under the
 * facilitating store checkbox or ticket card (no popup modal).
 */
export const InlineHandoverForm: React.FC<InlineHandoverFormProps> = ({
  value,
  users,
  onChange,
  showActions = false,
  onSave,
  onCancel,
  saveLabel = 'Save',
}) => {
  const matchedUser = useMemo(
    () => findUserByEmpId(value.employeeId, users),
    [value.employeeId, users]
  );

  const suggestions = useMemo(() => {
    const q = value.employeeId.trim().toLowerCase();
    if (!q) return users.slice(0, 5);
    return users
      .filter(
        (u) =>
          u.employeeId.toLowerCase().includes(q) ||
          u.fullName.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [value.employeeId, users]);

  const applyMatch = (user: PortalUser) => {
    onChange({
      ...value,
      employeeId: user.employeeId,
      fullName: user.fullName || '',
      designation: user.designation || 'Staff',
      mobile: user.mobile || '',
      handedOverAt: value.handedOverAt || new Date().toISOString(),
    });
  };

  const handleEmpIdChange = (rawVal: string) => {
    if (!rawVal.trim()) {
      onChange({
        ...value,
        employeeId: '',
        fullName: '',
        designation: '',
        mobile: '',
      });
      return;
    }
    const match = findUserByEmpId(rawVal, users);
    if (match) {
      onChange({
        ...value,
        employeeId: rawVal,
        fullName: match.fullName || '',
        designation: match.designation || 'Staff',
        mobile: match.mobile || '',
        handedOverAt: value.handedOverAt || new Date().toISOString(),
      });
    } else {
      onChange({
        ...value,
        employeeId: rawVal,
      });
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5 shadow-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1 mb-1">
            <IdCard className="w-3 h-3 text-blue-700" />
            Employee ID / Number *
          </label>
          <input
            type="text"
            value={value.employeeId}
            onChange={(e) => handleEmpIdChange(e.target.value)}
            placeholder="e.g. 118485"
            className="w-full px-3 py-2 bg-white border border-blue-200 focus:border-blue-600 rounded-lg text-xs font-mono text-slate-900 focus:outline-none"
          />
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1 mb-1">
            <UserCheck className="w-3 h-3 text-slate-500" />
            Employee Name *
          </label>
          <input
            type="text"
            value={value.fullName}
            onChange={(e) => onChange({ ...value, fullName: e.target.value })}
            readOnly={Boolean(matchedUser)}
            placeholder="Auto-filled"
            className={`w-full px-3 py-2 border rounded-lg text-xs focus:outline-none ${
              matchedUser
                ? 'bg-emerald-50/70 border-emerald-200 text-slate-900 font-semibold'
                : 'bg-white border-slate-300 text-slate-800 focus:border-blue-600'
            }`}
          />
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1 mb-1">
            <Briefcase className="w-3 h-3 text-slate-500" />
            Designation
          </label>
          <input
            type="text"
            value={value.designation}
            onChange={(e) => onChange({ ...value, designation: e.target.value })}
            readOnly={Boolean(matchedUser)}
            placeholder="Auto-filled"
            className={`w-full px-3 py-2 border rounded-lg text-xs focus:outline-none ${
              matchedUser
                ? 'bg-emerald-50/70 border-emerald-200 text-slate-900 font-medium'
                : 'bg-white border-slate-300 text-slate-800 focus:border-blue-600'
            }`}
          />
        </div>

        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1 mb-1">
            <Phone className="w-3 h-3 text-slate-500" />
            Contact Number
          </label>
          <input
            type="tel"
            value={value.mobile}
            onChange={(e) => onChange({ ...value, mobile: e.target.value })}
            readOnly={Boolean(matchedUser && matchedUser.mobile)}
            placeholder="Auto-filled"
            className={`w-full px-3 py-2 border rounded-lg text-xs font-mono focus:outline-none ${
              matchedUser && matchedUser.mobile
                ? 'bg-emerald-50/70 border-emerald-200 text-slate-900 font-semibold'
                : 'bg-white border-slate-300 text-slate-800 focus:border-blue-600'
            }`}
          />
        </div>
      </div>

      {matchedUser ? (
        <p className="flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Matched from Users list ({users.length} loaded)
        </p>
      ) : value.employeeId.trim().length > 0 ? (
        <p className="flex items-center gap-1 text-[10.5px] text-amber-800">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
          Not found in Users list — fill Name, Designation &amp; Contact manually.
        </p>
      ) : null}

      {!matchedUser && suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((u) => (
            <button
              key={u.employeeId}
              type="button"
              onClick={() => applyMatch(u)}
              className="px-2 py-0.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 hover:border-blue-300 rounded-md text-[10px] font-medium text-slate-700 transition-colors"
            >
              <span className="font-mono font-bold">{u.employeeId}</span> · {u.fullName.split(' ')[0]}
            </button>
          ))}
        </div>
      )}

      {showActions && (
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-semibold transition-all"
            >
              Cancel
            </button>
          )}
          {onSave && (
            <button
              type="button"
              disabled={!value.employeeId.trim() || !value.fullName.trim()}
              onClick={onSave}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{saveLabel}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
