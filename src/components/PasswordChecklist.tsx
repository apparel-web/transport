import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { checkStrongPassword, getDefaultPassword } from '../services/authService';

interface PasswordChecklistProps {
  password: string;
  employeeId: string;
}

export const PasswordChecklist: React.FC<PasswordChecklistProps> = ({ password, employeeId }) => {
  const checks = checkStrongPassword(password, employeeId);
  const defaultPwd = getDefaultPassword(employeeId);

  const items: { ok: boolean; label: string }[] = [
    { ok: checks.minLength, label: 'At least 8 characters' },
    { ok: checks.hasUpper, label: 'One uppercase letter (A-Z)' },
    { ok: checks.hasLower, label: 'One lowercase letter (a-z)' },
    { ok: checks.hasNumber, label: 'One number (0-9)' },
    { ok: checks.hasSpecial, label: 'One special symbol (!@#$%^&*)' },
    { ok: checks.notDefault, label: `Not the default password (${defaultPwd})` },
  ];

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
      <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
        Strong Password Requirements
      </p>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
        {items.map((item) => (
          <li
            key={item.label}
            className={`flex items-center gap-1.5 ${
              item.ok ? 'text-emerald-700 font-semibold' : 'text-slate-500'
            }`}
          >
            {item.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
            )}
            <span className="leading-snug">{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
