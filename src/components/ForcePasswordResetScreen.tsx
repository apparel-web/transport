import React, { useState } from 'react';
import { UserSession, Language } from '../types';
import { Lock, ShieldAlert, Eye, EyeOff, LogOut, CheckCircle2 } from 'lucide-react';
import { checkStrongPassword } from '../services/authService';
import { PasswordChecklist } from './PasswordChecklist';

interface ForcePasswordResetScreenProps {
  session: UserSession;
  onCompleteReset: (newPassword: string) => Promise<void> | void;
  onLogout: () => void;
  lang: Language;
}

/**
 * Mandatory strong password setup screen shown immediately after a user logs in
 * with their default `<Employee Number>123` password. Cannot be skipped.
 */
export const ForcePasswordResetScreen: React.FC<ForcePasswordResetScreenProps> = ({
  session,
  onCompleteReset,
  onLogout,
}) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const checks = checkStrongPassword(newPassword, session.employeeId);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const canSubmit = checks.isValid && passwordsMatch && !isSaving;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checks.isValid) {
      setErrorMsg('Please meet all strong password requirements listed below.');
      return;
    }
    if (!passwordsMatch) {
      setErrorMsg('New password and Confirm password do not match.');
      return;
    }
    setErrorMsg('');
    setIsSaving(true);
    try {
      await onCompleteReset(newPassword);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not save password to database. Please check your connection and try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center items-center p-4 text-slate-800">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xl space-y-5">
        <div className="text-center space-y-2">
          <div className="inline-flex p-3 bg-amber-50 border border-amber-200 rounded-2xl text-amber-700">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Reset Your Password to Continue
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            You signed in using your default password. For security, please create a permanent
            strong password for your Employee Number.
          </p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Employee No:</strong>{' '}
              <span className="font-mono font-bold text-blue-700">{session.employeeId}</span>
            </span>
            <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded-full text-[10px] font-bold uppercase">
              {session.userTypeLabel || session.role}
            </span>
          </div>
          <p>
            <strong>Name:</strong> {session.fullName}
          </p>
          {session.designation && (
            <p>
              <strong>Designation:</strong> {session.designation}
            </p>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              New Strong Password
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </span>
              <input
                type={showNew ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Create a strong password"
                autoComplete="new-password"
                className="w-full pl-10 pr-10 py-3 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                aria-label={showNew ? 'Hide password' : 'Show password'}
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <PasswordChecklist password={newPassword} employeeId={session.employeeId} />

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Confirm New Password
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </span>
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Re-enter your new password"
                autoComplete="new-password"
                className={`w-full pl-10 pr-10 py-3 bg-white border rounded-xl text-slate-800 text-sm focus:outline-none ${
                  confirmPassword.length > 0
                    ? passwordsMatch
                      ? 'border-emerald-400 focus:border-emerald-600'
                      : 'border-rose-400 focus:border-rose-600'
                    : 'border-slate-300 focus:border-blue-600'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {confirmPassword.length > 0 && (
              <p
                className={`mt-1 text-[11px] font-medium flex items-center gap-1 ${
                  passwordsMatch ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {passwordsMatch && <CheckCircle2 className="w-3.5 h-3.5" />}
                {passwordsMatch ? 'Passwords match.' : 'Passwords do not match.'}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full py-3.5 bg-[#1e40af] hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold rounded-xl shadow-md transition-all text-sm"
          >
            {isSaving ? 'Saving Password...' : 'Save Permanent Password & Continue'}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out and switch Employee Number</span>
          </button>
        </div>
      </div>
    </div>
  );
};
